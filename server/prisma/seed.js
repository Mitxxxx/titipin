import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const prisma = new PrismaClient();

async function main() {
  const accounts = [
    ["Admin NEXORA", "admin@nexora.test", "Admin123!", "ADMIN"],
    ["Kurir NEXORA", "courier@nexora.test", "Courier123!", "COURIER"],
    ["Pelanggan Demo", "customer@nexora.test", "Customer123!", "CUSTOMER"]
  ];
  for (const [name,email,password,role] of accounts) {
    await prisma.user.upsert({
      where: { email },
      update: {},
      create: { name, email, passwordHash: await bcrypt.hash(password, 12), role }
    });
  }
  const products = [
    { name:"Wireless Headphone", description:"Headphone nirkabel untuk aktivitas sehari-hari.", category:"Elektronik", price:249000, stock:20, imageUrl:"https://images.unsplash.com/photo-1505740420928-5e560c06d30e" },
    { name:"Mechanical Keyboard", description:"Keyboard mekanikal nyaman untuk bekerja dan bermain.", category:"Aksesoris", price:389000, stock:15, imageUrl:"https://images.unsplash.com/photo-1587829741301-dc798b83add3" },
    { name:"Smart Watch", description:"Jam pintar dengan desain minimalis.", category:"Elektronik", price:599000, stock:12, imageUrl:"https://images.unsplash.com/photo-1523275335684-37898b6baf30" },
    { name:"Everyday Backpack", description:"Tas praktis untuk sekolah dan perjalanan.", category:"Fashion", price:179000, stock:30, imageUrl:"https://images.unsplash.com/photo-1553062407-98eeb64c6a62" }
  ];
  for (const p of products) {
    await prisma.product.upsert({ where:{ id: p.name.toLowerCase().replaceAll(" ","-") }, update:{}, create:{ id:p.name.toLowerCase().replaceAll(" ","-"), ...p } }).catch(async()=>{
      const found = await prisma.product.findFirst({where:{name:p.name}});
      if (!found) await prisma.product.create({data:p});
    });
  }
}
main().then(()=>console.log("Seed selesai.")).catch(e=>{console.error(e);process.exit(1)}).finally(()=>prisma.$disconnect());
