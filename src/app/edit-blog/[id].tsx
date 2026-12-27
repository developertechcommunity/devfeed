import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, usePreventRemove, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ArticleBody } from "@/components/article-body";
import { LoadState } from "@/components/load-state";
import { PrivatePhoto } from "@/components/post-photos";
import { ScreenHeader } from "@/components/screen-header";
import { SegmentedTabs } from "@/components/segmented-tabs";
import { useAuth } from "@/lib/auth";
import {
  BLOG_COVERS,
  BlogConflictError,
  blogKeys,
  deleteBlogPost,
  fetchBlogPost,
  MAX_BLOG_BODY,
  MAX_BLOG_TITLE,
  MIN_BLOG_TITLE,
  removeCover,
  saveBlogPost,
} from "@/lib/blog";
import { confirmAction, confirmDelete } from "@/lib/confirm";
import { eventKeys, fetchManagedCommunities } from "@/lib/events";
import { applyFormat, type Format, type Selection } from "@/lib/markdown";
import { pickPostPhotos, uploadPhoto } from "@/lib/photos";
import { useGoBack } from "@/lib/use-go-back";
import type { BlogDraft, BlogRow, Community } from "@/types/db";

const AUTOSAVE = 2000;

type Mode = "write" | "preview";
const MODES: { id: Mode; title: string }[] = [
  { id: "write", title: "Yaz" },
  { id: "preview", title: "Önizle" },
];

const FORMATS: { id: Format; title: string }[] = [
  { id: "heading", title: "Başlık" },
  { id: "bold", title: "Kalın" },
  { id: "list", title: "Liste" },
  { id: "link", title: "Bağlantı" },
  { id: "code", title: "Kod" },
];

// /edit-blog/new yeni taslak açar, /edit-blog/<id> var olan yazıyı düzenler
export default function EditBlogScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const isNew = id === "new";

  const communities = useQuery({
    queryKey: eventKeys.communities,
    enabled: isNew && Boolean(user),
    queryFn: () => fetchManagedCommunities(user!.id),
    staleTime: 0,
  });
  // Eski kopya düzenlenmesin diye her açılışta yeniden okunuyor, bellekteki gösterilmiyor
  const post = useQuery({
    queryKey: [...blogKeys.post(id, user?.id), "form"],
    enabled: !isNew,
    staleTime: 0,
    gcTime: 0,
    queryFn: () => fetchBlogPost(id),
  });

  if (isNew && communities.data?.length) {
    return <BlogForm communities={communities.data} post={null} />;
  }
  if (post.isFetchedAfterMount && post.data?.can_manage) {
    return <BlogForm key={id} communities={[]} post={post.data} />;
  }

  const source = isNew ? communities : post;
  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <ScreenHeader title="Yazı" />
      <LoadState
        fill
        isLoading={isNew ? communities.isFetching : !post.isFetchedAfterMount}
        error={source.error}
        errorText="Yazı yüklenemedi."
        emptyText="Blogda yalnızca organizatörler yazabilir."
        onRetry={() => source.refetch()}
      />
    </SafeAreaView>
  );
}

const isSame = (a: BlogDraft, b: BlogDraft) =>
  a.title === b.title && a.body === b.body && a.cover?.path === b.cover?.path;

function BlogForm({ communities, post }: { communities: Community[]; post: BlogRow | null }) {
  const router = useRouter();
  const goBack = useGoBack();
  const queryClient = useQueryClient();
  const { height } = useWindowDimensions();

  const [draft, setDraft] = useState<BlogDraft>({
    communityId: post?.community_id ?? communities[0].id,
    title: post?.title ?? "",
    body: post?.body ?? "",
    cover: post?.cover ?? null,
  });
  // Sunucudaki hali. Sıradaki kayıt, bir öncekinin sonucunu görsün diye ref'te de duruyor.
  const [saved, setSaved] = useState(draft);
  const version = useRef(post ? { id: post.id, updatedAt: post.updated_at! } : null);
  const [isStored, setIsStored] = useState(post !== null);
  const isPublished = Boolean(post?.published_at);

  const [mode, setMode] = useState<Mode>("write");
  const [selection, setSelection] = useState<Selection>({ start: 0, end: 0 });
  // Düğmeyle işaret eklenince imleci taşımak için, sonra yeniden serbest kalıyor
  const [forced, setForced] = useState<Selection>();

  const isDirty = !isSame(draft, saved);
  const isEmpty = !draft.title.trim() && !draft.body.trim() && !draft.cover;

  const save = useMutation({
    // Kendiliğinden kayıt sürerken yayınlanırsa sıraya girsin
    scope: { id: "blog-save" },
    mutationFn: async ({ values, publish }: { values: BlogDraft; publish: boolean }) => {
      const result = await saveBlogPost(values, version.current, publish);
      version.current = { id: result.id, updatedAt: result.updatedAt };
      if (result.oldCover) removeCover(result.oldCover).catch(() => {});
      return result.id;
    },
    onSuccess: (_id, { values }) => {
      setSaved(values);
      setIsStored(true);
      queryClient.invalidateQueries({ queryKey: blogKeys.all });
    },
  });
  const { mutate: saveNow } = save;
  const isBlocked = save.error instanceof BlogConflictError;

  // Taslak yazarken kendiliğinden kaydedilir. Yayındaki yazı yalnızca Güncelle ile değişir.
  const autosave = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isPublishing = save.isPending && Boolean(save.variables?.publish);
  useEffect(() => {
    if (isPublished || isPublishing || !isDirty || isEmpty || isBlocked) return;
    autosave.current = setTimeout(() => saveNow({ values: draft, publish: false }), AUTOSAVE);
    return () => clearTimeout(autosave.current);
  }, [draft, isPublished, isPublishing, isDirty, isEmpty, isBlocked, saveNow]);

  const cover = useMutation({
    mutationFn: async () => {
      const [photo] = await pickPostPhotos(1);
      if (!photo) return null;
      const path = await uploadPhoto(BLOG_COVERS, draft.communityId, photo).catch(() => {
        throw new Error("Kapak yüklenemedi. Tekrar dene.");
      });
      return { path, width: photo.width, height: photo.height };
    },
    onSuccess: (added) => {
      if (added) changeCover(added);
    },
  });

  // Kaydedilmiş kapağı yazı kaydedilince sunucu bildirir, kaydedilmemişi burada silinir
  function changeCover(next: BlogDraft["cover"]) {
    dropUnsavedCover();
    setDraft((current) => ({ ...current, cover: next }));
  }
  function dropUnsavedCover() {
    if (draft.cover && draft.cover.path !== saved.cover?.path && !save.isPending) {
      removeCover(draft.cover.path).catch(() => {});
    }
  }

  const remove = useMutation({
    mutationFn: () => {
      clearTimeout(autosave.current);
      return deleteBlogPost(version.current!.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: blogKeys.all });
      leaveFreely();
      // Silinen yazının sayfasına dönülmesin
      if (isPublished) router.dismissTo("/blog");
      else goBack();
    },
  });

  // Ekrandan her çıkış buradan geçer. Taslak önce kaydedilir; yayındaki yazıda ve
  // kaydedilemeyen taslakta sorulur, yoksa ekran kapanamazdı.
  const leaveFreely = usePreventRemove(isDirty && (isPublished || !isEmpty), ({ repeat }) => {
    clearTimeout(autosave.current);
    if (isPublishing && !save.isPaused) return;
    if (isPublished || save.error || save.isPaused) {
      confirmAction("Kaydetmediğin değişiklikler silinsin mi?", "Sil", () => {
        dropUnsavedCover();
        repeat();
      });
    } else {
      saveNow({ values: draft, publish: false }, { onSuccess: repeat });
    }
  });

  function publish() {
    // Bekleyen otomatik kayıt yayınlamanın arkasından gelip yazıyı taslağa döndürmesin
    clearTimeout(autosave.current);
    saveNow(
      { values: draft, publish: true },
      {
        onSuccess: (id) => {
          leaveFreely();
          if (isPublished) goBack();
          else router.replace({ pathname: "/blog/[id]", params: { id } });
        },
      }
    );
  }

  function insert(format: Format) {
    const next = applyFormat(draft.body, selection, format);
    if (next.text.length > MAX_BLOG_BODY) return;
    setDraft({ ...draft, body: next.text });
    setSelection(next.selection);
    setForced(next.selection);
  }

  const canPublish =
    draft.title.trim().length >= MIN_BLOG_TITLE &&
    draft.body.trim().length > 0 &&
    (!isPublished || isDirty) &&
    !isBlocked &&
    !cover.isPending &&
    !remove.isPending;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1"
      >
        <View className="flex-row items-center gap-4 px-4 py-3">
          <Pressable onPress={goBack} hitSlop={8} className="tap" accessibilityRole="button">
            <Text className="text-base text-zinc-400">Kapat</Text>
          </Pressable>
          <Text className="flex-1 text-right text-sm text-zinc-500" accessibilityLiveRegion="polite">
            {save.isPending
              ? "Kaydediliyor"
              : isPublished
                ? isDirty
                  ? "Kaydedilmedi"
                  : "Yayında"
                : isStored && !isDirty
                  ? "Taslak kaydedildi"
                  : "Taslak"}
          </Text>
          <Pressable
            onPress={() =>
              isPublished
                ? publish()
                : confirmAction(
                    "Yazı yayınlansın mı? Hesabı olmayanlar da okuyabilir.",
                    "Yayınla",
                    publish
                  )
            }
            disabled={!canPublish}
            className={`rounded-full px-5 py-2 ${
              canPublish ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
            }`}
            accessibilityRole="button"
          >
            <Text className="font-semibold text-white">{isPublished ? "Güncelle" : "Yayınla"}</Text>
          </Pressable>
        </View>
        <SegmentedTabs tabs={MODES} selected={mode} onSelect={setMode} />

        {save.error ? (
          <Text className="px-4 pt-3 text-sm text-red-400">{save.error.message}</Text>
        ) : null}

        <ScrollView
          className="flex-1"
          contentContainerClassName="px-4 pb-8 pt-5"
          keyboardShouldPersistTaps="handled"
        >
          {mode === "preview" ? (
            <>
              <Text className="text-3xl font-bold leading-10 text-white">
                {draft.title.trim() || "Başlıksız"}
              </Text>
              {draft.body.trim() ? (
                <ArticleBody source={draft.body} />
              ) : (
                <Text className="mt-4 text-base text-zinc-500">Metin boş.</Text>
              )}
            </>
          ) : (
            <>
              {communities.length > 1 && !isStored && !draft.cover ? (
                <View className="mb-4 flex-row flex-wrap gap-2">
                  {communities.map((community) => (
                    <Pressable
                      key={community.id}
                      onPress={() => setDraft({ ...draft, communityId: community.id })}
                      className={`rounded-full border px-4 py-2 ${
                        community.id === draft.communityId ? "border-blue-500" : "border-zinc-800"
                      }`}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: community.id === draft.communityId }}
                    >
                      <Text className="text-sm text-zinc-300">{community.name}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {draft.cover ? (
                <View
                  className="mb-4 overflow-hidden rounded-xl bg-zinc-900"
                  style={{ aspectRatio: 2 }}
                >
                  <PrivatePhoto
                    key={draft.cover.path}
                    photo={draft.cover}
                    fit="cover"
                    bucket={BLOG_COVERS}
                  />
                  <Pressable
                    onPress={() => changeCover(null)}
                    className="absolute right-2 top-2 h-9 w-9 items-center justify-center rounded-full bg-black/70"
                    accessibilityRole="button"
                    accessibilityLabel="Kapağı kaldır"
                  >
                    <Ionicons name="close" size={20} color="#fff" />
                  </Pressable>
                </View>
              ) : null}
              <Pressable
                onPress={() => cover.mutate()}
                disabled={cover.isPending}
                className="self-start rounded-lg border border-zinc-800 px-3 py-2.5 active:bg-zinc-900"
                accessibilityRole="button"
              >
                <Text className="text-sm text-zinc-300">
                  {cover.isPending
                    ? "Yükleniyor"
                    : draft.cover
                      ? "Kapağı değiştir"
                      : "Kapak fotoğrafı ekle"}
                </Text>
              </Pressable>
              {cover.error ? (
                <Text className="mt-2 text-sm text-red-400">{cover.error.message}</Text>
              ) : null}

              <TextInput
                className="mt-4 py-2 text-2xl font-bold text-white"
                placeholder="Yazının başlığı"
                placeholderTextColor="#878791"
                value={draft.title}
                onChangeText={(title) => setDraft({ ...draft, title })}
                editable={!isPublishing}
                maxLength={MAX_BLOG_TITLE}
                accessibilityLabel="Yazının başlığı"
              />

              <View className="mt-2 flex-row flex-wrap gap-2">
                {FORMATS.map(({ id, title }) => (
                  <Pressable
                    key={id}
                    onPress={() => insert(id)}
                    className="rounded-lg border border-zinc-800 px-3 py-2.5 active:bg-zinc-900"
                    accessibilityRole="button"
                    accessibilityLabel={`${title} ekle`}
                  >
                    <Text className="text-sm text-zinc-300">{title}</Text>
                  </Pressable>
                ))}
              </View>

              <TextInput
                className="mt-4 text-[17px] leading-7 text-zinc-100"
                style={{ minHeight: Math.max(280, height - 420) }}
                placeholder="Yazmaya başla. Boş satır yeni paragraf açar."
                placeholderTextColor="#878791"
                multiline
                textAlignVertical="top"
                editable={!isPublishing}
                value={draft.body}
                onChangeText={(body) => {
                  setForced(undefined);
                  setDraft({ ...draft, body });
                }}
                selection={forced}
                onSelectionChange={({ nativeEvent }) => {
                  setSelection(nativeEvent.selection);
                  setForced(undefined);
                }}
                maxLength={MAX_BLOG_BODY}
                accessibilityLabel="Yazının metni"
              />

              {isStored ? (
                <View className="mt-6 gap-3 border-t border-zinc-900 pt-6">
                  {isPublished ? (
                    <Pressable
                      onPress={() =>
                        confirmAction(
                          "Yazı yayından kalksın mı? Taslaklara döner, yorumları ve beğenileri görünmez olur.",
                          "Kaldır",
                          () =>
                            saveNow(
                              { values: draft, publish: false },
                              {
                                onSuccess: () => {
                                  leaveFreely();
                                  router.dismissTo("/blog");
                                },
                              }
                            )
                        )
                      }
                      disabled={save.isPending || isBlocked}
                      className="items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
                      accessibilityRole="button"
                    >
                      <Text className="font-medium text-white">Yayından kaldır</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() =>
                      confirmDelete(
                        isPublished
                          ? "Yazı, yorumları ve beğenileri silinsin mi?"
                          : "Bu taslak silinsin mi?",
                        () => remove.mutate()
                      )
                    }
                    disabled={remove.isPending}
                    className="items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
                    accessibilityRole="button"
                  >
                    {remove.isPending ? (
                      <ActivityIndicator size="small" color="#f87171" />
                    ) : (
                      <Text className="font-medium text-red-400">Yazıyı sil</Text>
                    )}
                  </Pressable>
                  {remove.error ? (
                    <Text className="text-sm text-red-400">Yazı silinemedi. Tekrar dene.</Text>
                  ) : null}
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
