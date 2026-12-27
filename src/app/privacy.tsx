import { LegalScreen } from "@/components/legal-screen";
import { PRIVACY } from "@/lib/legal";

export default function PrivacyScreen() {
  return <LegalScreen title="Gizlilik metni" sections={PRIVACY} />;
}
