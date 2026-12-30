import { DemoGroup } from "@/app/demo/_parts/Asisten";
import { demoTitle } from "@/lib/demo/title";

export const generateMetadata = () => demoTitle("Asisten WhatsApp", "WhatsApp assistant");

export default function Page() {
  return <DemoGroup />;
}
