import { DemoKafaroh } from "@/app/demo/_parts/Piket";
import { demoTitle } from "@/lib/demo/title";

export const generateMetadata = () => demoTitle("Kafaroh", "Kafaroh");

export default function Page() {
  return <DemoKafaroh />;
}
