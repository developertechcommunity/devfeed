import { Link, usePathname, type Href } from "expo-router";
import { Text, View } from "react-native";

import { COMMUNITY_NAME } from "@/lib/community";
import { afterSignIn } from "@/lib/welcome";

// Blogu hesabı olmadan okuyana, yorumların yerinde görünür
export function JoinInvite() {
  return (
    <View className="items-center border-t border-zinc-900 px-6 py-10">
      <Text className="text-center text-lg font-bold text-white">
        {COMMUNITY_NAME} burada buluşuyor
      </Text>
      <Text className="mt-2 text-center text-[15px] leading-6 text-zinc-400">
        Yorumları okumak, yazmak ve yazıları kaydetmek için topluluğa katıl.
      </Text>
      <View className="mt-5 flex-row items-center gap-6">
        <SignInLink
          href="/register"
          title="Kayıt ol"
          className="rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white"
        />
        <SignInLink
          href="/login"
          title="Giriş yap"
          className="py-3 font-semibold text-blue-400"
        />
      </View>
    </View>
  );
}

// Girişten sonra okuduğu sayfaya dönsün
export function SignInLink({
  href,
  title,
  className,
}: {
  href: Href;
  title: string;
  className: string;
}) {
  const pathname = usePathname();
  return (
    <Link href={href} onPress={() => afterSignIn.set(pathname)} className={className}>
      {title}
    </Link>
  );
}
