import 'dotenv/config';
import express from 'express';import mongoose from 'mongoose';import bcrypt from 'bcryptjs';import jwt from 'jsonwebtoken';import helmet from 'helmet';import cors from 'cors';import rateLimit from 'express-rate-limit';import {z} from 'zod';
const {JWT_SECRET,MONGO_URI,PORT=8080,CLIENT_ORIGIN='http://localhost:4200'}=process.env;if(!JWT_SECRET||JWT_SECRET.length<32||!MONGO_URI)throw Error('Configure JWT_SECRET (32+ characters) and MONGO_URI');
const app=express();app.use(helmet(),cors({origin:CLIENT_ORIGIN}),express.json({limit:'100kb'}));app.use(rateLimit({windowMs:60000,limit:300}));
const schema=(fields)=>new mongoose.Schema(fields,{timestamps:true});const O=mongoose.Schema.Types.ObjectId;
const User=mongoose.model('User',schema({name:String,email:{type:String,unique:true},password:String}));
const Workspace=mongoose.model('Workspace',schema({name:String,members:[{user:{type:O,ref:'User'},role:{type:String,enum:['owner','editor','viewer']}}]}));
const Board=mongoose.model('Board',schema({workspace:{type:O,index:true},name:String}));
const Task=mongoose.model('Task',schema({board:{type:O,index:true},title:String,description:String,status:{type:String,enum:['Todo','In Progress','Review','Done'],default:'Todo'},priority:{type:String,enum:['Low','Medium','High'],default:'Medium'},dueDate:String,assignee:{type:O,ref:'User'},comments:[{author:{type:O,ref:'User'},text:String,createdAt:Date}]}));
const fail=(status,message)=>Object.assign(new Error(message),{status});const str=z.string().trim().min(1).max(120);const id=z.string().regex(/^[a-f\d]{24}$/i);const email=z.string().trim().email().transform(s=>s.toLowerCase());const password=z.string().min(8).max(72);const authLimit=rateLimit({windowMs:900000,limit:30});
app.get('/api/health',(_,r)=>r.json({ok:mongoose.connection.readyState===1}));
const token=u=>jwt.sign({sub:String(u._id)},JWT_SECRET,{expiresIn:'2h',algorithm:'HS256'});
app.post('/api/register',authLimit,async(q,r)=>{const d=z.object({name:str,email,password}).parse(q.body);const u=await User.create({...d,password:await bcrypt.hash(d.password,12)});r.status(201).json({token:token(u),name:u.name});});
app.post('/api/login',authLimit,async(q,r)=>{const d=z.object({email,password}).parse(q.body);const u=await User.findOne({email:d.email});if(!u||!await bcrypt.compare(d.password,u.password))throw fail(401,'Invalid credentials');r.json({token:token(u),name:u.name});});
app.use('/api',(q,r,n)=>{try{q.uid=jwt.verify(q.headers.authorization?.split(' ')[1],JWT_SECRET,{algorithms:['HS256']}).sub;n();}catch{n(fail(401,'Sign in required'));}});
async function access(q,wid,write=false,owner=false){const w=await Workspace.findById(id.parse(wid));const m=w?.members.find(m=>String(m.user)===q.uid);if(!m)throw fail(404,'Workspace not found');if((write&&m.role==='viewer')||(owner&&m.role!=='owner'))throw fail(403,'Permission denied');return w;}
async function board(q,bid,write=false){const b=await Board.findById(id.parse(bid));if(!b)throw fail(404,'Board not found');await access(q,String(b.workspace),write);return b;}
app.get('/api/workspaces',async(q,r)=>r.json(await Workspace.find({'members.user':q.uid})));
app.post('/api/workspaces',async(q,r)=>r.status(201).json(await Workspace.create({name:str.parse(q.body.name),members:[{user:q.uid,role:'owner'}]})));
app.get('/api/workspaces/:id/members',async(q,r)=>{const w=await access(q,q.params.id);await w.populate('members.user','name email');r.json(w.members);});
app.post('/api/workspaces/:id/members',async(q,r)=>{const w=await access(q,q.params.id,true,true);const d=z.object({email,role:z.enum(['editor','viewer'])}).parse(q.body);const u=await User.findOne({email:d.email});if(!u)throw fail(404,'User must register first');if(w.members.some(m=>String(m.user)===String(u._id)))throw fail(409,'Already a member');await Workspace.updateOne({_id:w._id,'members.user':{$ne:u._id}},{$push:{members:{user:u._id,role:d.role}}});r.json({ok:true});});
app.get('/api/workspaces/:id/boards',async(q,r)=>{await access(q,q.params.id);r.json(await Board.find({workspace:q.params.id}));});
app.post('/api/workspaces/:id/boards',async(q,r)=>{await access(q,q.params.id,true);r.status(201).json(await Board.create({workspace:q.params.id,name:str.parse(q.body.name)}));});
app.get('/api/boards/:id/tasks',async(q,r)=>{await board(q,q.params.id);r.json(await Task.find({board:q.params.id}).populate('comments.author','name'));});
const taskInput=z.object({title:str,description:z.string().max(5000).optional(),status:z.enum(['Todo','In Progress','Review','Done']).optional(),priority:z.enum(['Low','Medium','High']).optional(),dueDate:z.string().max(10).optional()});
app.post('/api/boards/:id/tasks',async(q,r)=>{await board(q,q.params.id,true);r.status(201).json(await Task.create({...taskInput.parse(q.body),board:q.params.id}));});
async function task(q,write=true){const t=await Task.findById(id.parse(q.params.id));if(!t)throw fail(404,'Task not found');await board(q,String(t.board),write);return t;}
app.patch('/api/tasks/:id',async(q,r)=>{const t=await task(q);r.json(await Task.findByIdAndUpdate(t._id,{$set:taskInput.partial().parse(q.body)},{new:true,runValidators:true}));});
app.delete('/api/tasks/:id',async(q,r)=>{const t=await task(q);await t.deleteOne();r.status(204).end();});
app.post('/api/tasks/:id/comments',async(q,r)=>{const t=await task(q);await Task.updateOne({_id:t._id},{$push:{comments:{author:q.uid,text:z.string().trim().min(1).max(2000).parse(q.body.text),createdAt:new Date()}}});r.json({ok:true});});
app.use((e,q,r,n)=>{const status=e instanceof z.ZodError?400:e.code===11000?409:e.status||500;if(status===500)console.error(e);r.status(status).json({error:status===500?'Server error':e.code===11000?'Already exists':e.message});});
await mongoose.connect(MONGO_URI);app.listen(PORT,()=>console.log('TaskForge API ready',PORT));
