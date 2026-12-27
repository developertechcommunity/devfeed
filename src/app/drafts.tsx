import { SafeAreaView } from "react-native-safe-area-context";

import { BlogList } from "@/components/blog-list";
import { ScreenHeader } from "@/components/screen-header";

export default function DraftsScreen() {
  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <ScreenHeader title="Taslaklar" />
      <BlogList
        list="drafts"
        emptyText="Taslak yok."
        emptyHint="Yazmaya başladığın yazı kendiliğinden buraya kaydedilir. Bütün organizatörler görür ve düzenleyebilir."
      />
    </SafeAreaView>
  );
}
