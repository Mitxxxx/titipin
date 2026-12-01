import "dotenv/config";
import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import crypto from "node:crypto";

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.includes("CHANGE_THIS")) {
  console.warn("PERINGATAN: ubah JWT_SECRET di server/.env sebelum penggunaan selain lokal.");
}
app.use(cors({ origin: [process.env.CLIENT_ORIGIN, process.env.ADMIN_ORIGIN].filter(Boolean) }));
app.use(express.json({ limit: "1mb" }));

const safeUser = ({passwordHash, ...u}) => u;
const sign = u => jwt.sign({ id:u.id, role:u.role }, JWT_SECRET || "local-only-secret", {expiresIn:"2d"});
async function auth(req,res,next) {
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i,"");
    if (!token) return res.status(401).json({error:"Silakan login terlebih dahulu."});
    const payload = jwt.verify(token, JWT_SECRET || "local-only-secret");
    req.user = await prisma.user.findUnique({where:{id:payload.id}});
    if (!req.user) return res.status(401).json({error:"Akun tidak ditemukan."});
    next();
  } catch { return res.status(401).json({error:"Token tidak valid atau kedaluwarsa."}); }
}
const allow = (...roles) => (req,res,next) => roles.includes(req.user?.role) ? next() : res.status(403).json({error:"Akses ditolak."});
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);

app.get("/api/health", (req,res)=>res.json({status:"ok", service:"NEXORA API"}));

app.post("/api/auth/register", asyncRoute(async(req,res)=>{
  const schema = z.object({name:z.string().min(2),email:z.string().email(),password:z.string().min(8),phone:z.string().optional()});
  const data = schema.parse(req.body);
  if (await prisma.user.findUnique({where:{email:data.email}})) return res.status(409).json({error:"Email sudah terdaftar."});
  const { password, ...profile } = data;
  const user = await prisma.user.create({data:{...profile,passwordHash:await bcrypt.hash(password,12),role:"CUSTOMER"}});
  res.status(201).json({token:sign(user),user:safeUser(user)});
}));
app.post("/api/auth/login", asyncRoute(async(req,res)=>{
  const data = z.object({email:z.string().email(),password:z.string().min(1)}).parse(req.body);
  const user = await prisma.user.findUnique({where:{email:data.email}});
  if (!user || !(await bcrypt.compare(data.password,user.passwordHash))) return res.status(401).json({error:"Email atau password salah."});
  res.json({token:sign(user),user:safeUser(user)});
}));
app.get("/api/auth/me",auth,(req,res)=>res.json({user:safeUser(req.user)}));

app.get("/api/products", asyncRoute(async(req,res)=>{
  const {q,category} = req.query;
  const products = await prisma.product.findMany({where:{active:true,...(category?{category:String(category)}:{}),...(q?{name:{contains:String(q)}}:{})},orderBy:{createdAt:"desc"}});
  res.json(products);
}));
app.get("/api/products/:id", asyncRoute(async(req,res)=>{
  const p = await prisma.product.findUnique({where:{id:req.params.id}});
  if (!p || !p.active) return res.status(404).json({error:"Produk tidak ditemukan."});
  res.json(p);
}));
app.post("/api/admin/products",auth,allow("ADMIN"),asyncRoute(async(req,res)=>{
  const d = z.object({name:z.string().min(2),description:z.string(),category:z.string(),price:z.number().int().positive(),stock:z.number().int().min(0),imageUrl:z.string().url().optional().or(z.literal(""))}).parse(req.body);
  res.status(201).json(await prisma.product.create({data:d}));
}));
app.patch("/api/admin/products/:id",auth,allow("ADMIN"),asyncRoute(async(req,res)=>{
  const d = z.object({name:z.string().min(2).optional(),description:z.string().optional(),category:z.string().optional(),price:z.number().int().positive().optional(),stock:z.number().int().min(0).optional(),imageUrl:z.string().url().optional().or(z.literal("")).optional(),active:z.boolean().optional()}).parse(req.body);
  res.json(await prisma.product.update({where:{id:req.params.id},data:d}));
}));
app.delete("/api/admin/products/:id",auth,allow("ADMIN"),asyncRoute(async(req,res)=>{
  await prisma.product.update({where:{id:req.params.id},data:{active:false}});
  res.json({message:"Produk dinonaktifkan."});
}));

app.post("/api/orders",auth,allow("CUSTOMER"),asyncRoute(async(req,res)=>{
  const d = z.object({
    items:z.array(z.object({productId:z.string(),quantity:z.number().int().positive().max(50)})).min(1),
    recipientName:z.string().min(2),recipientPhone:z.string().min(8),deliveryAddress:z.string().min(8),notes:z.string().max(500).optional()
  }).parse(req.body);
  const ids = [...new Set(d.items.map(i=>i.productId))];
  const products = await prisma.product.findMany({where:{id:{in:ids},active:true}});
  if (products.length !== ids.length) return res.status(400).json({error:"Ada produk yang tidak tersedia."});
  const quantities = new Map();
  for (const item of d.items) quantities.set(item.productId,(quantities.get(item.productId)||0)+item.quantity);
  for (const [id,qty] of quantities) {
    const p = products.find(x=>x.id===id);
    if (p.stock < qty) return res.status(400).json({error:`Stok ${p.name} tidak mencukupi.`});
  }
  const subtotal = products.reduce((sum,p)=>sum+p.price*quantities.get(p.id),0);
  const shippingFee = Number(process.env.SHIPPING_FEE || 12000);
  const order = await prisma.$transaction(async tx=>{
    for (const [id,qty] of quantities) {
      const changed = await tx.product.updateMany({where:{id,stock:{gte:qty}},data:{stock:{decrement:qty}}});
      if (!changed.count) throw new Error("Stok berubah. Silakan ulangi checkout.");
    }
    return tx.order.create({data:{
      orderNumber:"NX-"+crypto.randomBytes(4).toString("hex").toUpperCase(),
      customerId:req.user.id,subtotal,shippingFee,total:subtotal+shippingFee,
      recipientName:d.recipientName,recipientPhone:d.recipientPhone,deliveryAddress:d.deliveryAddress,notes:d.notes,
      items:{create:products.map(p=>({productId:p.id,name:p.name,price:p.price,quantity:quantities.get(p.id)}))}
    },include:{items:true}});
  });
  res.status(201).json(order);
}));
app.get("/api/orders/mine",auth,allow("CUSTOMER"),asyncRoute(async(req,res)=>{
  res.json(await prisma.order.findMany({where:{customerId:req.user.id},include:{items:true,courier:{select:{name:true,phone:true}}},orderBy:{createdAt:"desc"}}));
}));
app.get("/api/admin/overview",auth,allow("ADMIN"),asyncRoute(async(req,res)=>{
  const [orders,products,customers,revenue] = await Promise.all([
    prisma.order.count(),prisma.product.count({where:{active:true}}),prisma.user.count({where:{role:"CUSTOMER"}}),
    prisma.order.aggregate({where:{status:{not:"CANCELLED"}},_sum:{total:true}})
  ]);
  res.json({orders,products,customers,revenue:revenue._sum.total||0});
}));
app.get("/api/admin/orders",auth,allow("ADMIN"),asyncRoute(async(req,res)=>{
  res.json(await prisma.order.findMany({include:{items:true,customer:{select:{name:true,email:true,phone:true}},courier:{select:{name:true,email:true}}},orderBy:{createdAt:"desc"}}));
}));
app.patch("/api/admin/orders/:id",auth,allow("ADMIN"),asyncRoute(async(req,res)=>{
  const d = z.object({status:z.enum(["CONFIRMED","PREPARING","READY_FOR_PICKUP","CANCELLED"]),courierId:z.string().nullable().optional(),paymentStatus:z.enum(["UNPAID","PAID","REFUNDED"]).optional()}).parse(req.body);
  const order = await prisma.order.findUnique({where:{id:req.params.id}});
  if (!order) return res.status(404).json({error:"Pesanan tidak ditemukan."});
  if (d.courierId) {
    const c = await prisma.user.findUnique({where:{id:d.courierId}});
    if (!c || c.role!=="COURIER") return res.status(400).json({error:"Akun kurir tidak valid."});
  }
  res.json(await prisma.order.update({where:{id:req.params.id},data:d,include:{items:true}}));
}));
app.get("/api/admin/users",auth,allow("ADMIN"),asyncRoute(async(req,res)=>{
  res.json((await prisma.user.findMany({where:{role:{in:["CUSTOMER","COURIER"]}},select:{id:true,name:true,email:true,phone:true,role:true,createdAt:true}})));
}));
app.get("/api/courier/jobs",auth,allow("COURIER"),asyncRoute(async(req,res)=>{
  res.json(await prisma.order.findMany({where:{courierId:req.user.id,status:{in:["READY_FOR_PICKUP","ON_THE_WAY"]}},include:{items:true,customer:{select:{name:true,phone:true}}},orderBy:{updatedAt:"desc"}}));
}));
app.patch("/api/courier/jobs/:id",auth,allow("COURIER"),asyncRoute(async(req,res)=>{
  const {status} = z.object({status:z.enum(["ON_THE_WAY","DELIVERED"])}).parse(req.body);
  const order = await prisma.order.findFirst({where:{id:req.params.id,courierId:req.user.id}});
  if (!order) return res.status(404).json({error:"Tugas tidak ditemukan."});
  if (status==="DELIVERED" && order.status!=="ON_THE_WAY") return res.status(400).json({error:"Pesanan harus dalam perjalanan sebelum diselesaikan."});
  res.json(await prisma.order.update({where:{id:order.id},data:{status}}));
}));

app.use((err,req,res,next)=>{
  console.error(err);
  if (err instanceof z.ZodError) return res.status(400).json({error:"Data tidak valid.",details:err.issues});
  res.status(500).json({error:err.message || "Terjadi kesalahan server."});
});
app.listen(PORT,()=>console.log(`NEXORA API berjalan di http://localhost:${PORT}`));
