import { Link, type Href } from "expo-router";
import { View } from "react-native";

const LINKS: { href: Href; title: string }[] = [
  { href: "/blog", title: "Blog" },
  { href: "/rules", title: "Kurallar" },
  { href: "/privacy", title: "Gizlilik" },
];

// Giriş sayfasının ve kendi profilinin en altındaki sade bağlantılar
export function SiteFooter() {
  return (
    <View className="flex-row justify-center gap-6 py-6">
      {LINKS.map(({ href, title }) => (
        <Link key={title} href={href} className="p-1 text-sm text-zinc-500">
          {title}
        </Link>
      ))}
    </View>
  );
}
