import { ProductRequestStatus } from "@prisma/client";
import { requireRole } from "../../../lib/auth-guard";
import { db } from "../../../lib/db";
import { AdminRequests } from "../../../components/admin/AdminRequests";

export default async function AdminRequestsPage({searchParams}:{searchParams:Promise<{status?:string}>}){
 await requireRole("ADMIN");
 const params=await searchParams;const valid=Object.values(ProductRequestStatus).includes(params.status as ProductRequestStatus);const status=valid?params.status as ProductRequestStatus:undefined;
 const [requests,products]=await Promise.all([db.productRequest.findMany({where:status?{status}:{status:{in:["PENDING","CHECKING","QUOTED"]}},orderBy:{createdAt:"asc"},take:100,select:{id:true,requestedName:true,quantity:true,variant:true,description:true,status:true,createdAt:true,quotedUnitPrice:true,quoteNote:true,quoteExpiresAt:true,orderId:true,user:{select:{firstName:true,lastName:true,email:true}},product:{select:{id:true,name:true,status:true}}}}),db.product.findMany({where:{status:"ACTIVE",category:{slug:{notIn:["custom-orders"]}}},orderBy:{name:"asc"},take:100,select:{id:true,name:true}})]);
 return <main className="min-h-screen"><div className="packam-container py-8"><div className="flex flex-wrap justify-between gap-3"><h1 className="text-3xl font-black">Custom orders</h1><nav className="flex flex-wrap gap-2">{["PENDING","CHECKING","QUOTED","ORDERED","AVAILABLE","UNAVAILABLE","CANCELLED"].map(s=><a key={s} href={`/admin/requests?status=${s}`} className={`rounded-full px-3 py-2 text-xs font-bold ${status===s?"bg-[#feb80a]":"bg-white"}`}>{s}</a>)}</nav></div><AdminRequests requests={requests} products={products}/></div></main>;
}
