import { DashboardApp } from "@/components/DashboardApp";
import { getDashboardData } from "@/lib/collectors";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const initialData = await getDashboardData(false);
  return <DashboardApp initialData={initialData} />;
}
