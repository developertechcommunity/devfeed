import Ionicons from "@expo/vector-icons/Ionicons";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { FollowButton } from "@/components/follow-button";
import { LoadState } from "@/components/load-state";
import { PostList } from "@/components/post-list";
import { SiteFooter } from "@/components/site-footer";
import { signOut, useAuth } from "@/lib/auth";
import { fetchConversation, messageKeys, statusText } from "@/lib/messages";
import { fetchAuthorPage, nextCursor, postKeys } from "@/lib/posts";
import {
  fetchFollowInfo,
  fetchProfile,
  profileKeys,
  type FollowKind,
} from "@/lib/profiles";
import {
  fetchOpenReportCount,
  fetchSuspended,
  liftSuspension,
  safetyKeys,
} from "@/lib/safety";

// Profil sekmesi ve başka kullanıcıların sayfası aynı görünümü kullanıyor.
// Kendi profilinde düzenleme ve çıkış, başkasınınkinde takip düğmesi çıkıyor.
export function ProfileView({ userId }: { userId: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isMe = user?.id === userId;

  const profile = useQuery({
    queryKey: profileKeys.detail(userId),
    queryFn: () => fetchProfile(userId),
  });

  const follow = useQuery({
    queryKey: profileKeys.follow(userId),
    enabled: Boolean(user),
    queryFn: () => fetchFollowInfo(userId, user!.id),
  });

  // null: organizatör değil
  const reportCount = useQuery({
    queryKey: safetyKeys.reportCount,
    enabled: Boolean(user),
    queryFn: fetchOpenReportCount,
  });
  const isOrganizer = typeof reportCount.data === "number";

  const suspended = useQuery({
    queryKey: safetyKeys.suspension(userId),
    enabled: isMe || isOrganizer,
    queryFn: () => fetchSuspended(userId),
  });
  const lift = useMutation({
    mutationFn: () => liftSuspension(userId),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: safetyKeys.suspension(userId) }),
  });

  const conversation = useQuery({
    queryKey: messageKeys.status(userId),
    enabled: Boolean(user) && !isMe,
    queryFn: () => fetchConversation(userId),
  });

  const posts = useInfiniteQuery({
    queryKey: postKeys.author(userId),
    queryFn: ({ pageParam }) => fetchAuthorPage(userId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
  });

  function openFollows(kind: FollowKind) {
    router.push({ pathname: "/follows/[id]", params: { id: userId, kind } });
  }

  if (!profile.data) {
    return (
      <View className="flex-1">
        <LoadState
          fill
          isLoading={profile.isLoading}
          error={profile.error}
          errorText="Profil yüklenemedi."
          emptyText="Böyle bir kullanıcı yok."
          onRetry={() => profile.refetch()}
        />
        {isMe && !profile.isLoading ? (
          <View className="px-6 pb-6">
            <SignOutButton />
          </View>
        ) : null}
      </View>
    );
  }

  const {
    username,
    display_name,
    headline,
    skills,
    bio,
    github_username,
    linkedin_username,
    avatar_url,
  } = profile.data;
  const name = display_name ?? username;

  const header = (
    <View className="border-b border-zinc-900 px-6 py-8">
      <Avatar name={name} url={avatar_url} size="lg" />

      <Text className="mt-4 text-2xl font-bold text-white">{name}</Text>
      <Text className="text-base text-zinc-500">@{username}</Text>
      {headline ? (
        <Text className="mt-2 text-base font-medium text-zinc-200">{headline}</Text>
      ) : null}

      {skills.length ? (
        <View className="mt-3 flex-row flex-wrap gap-2">
          {skills.map((skill) => (
            <Text
              key={skill}
              className="rounded-full border border-zinc-800 px-3 py-1 text-sm text-zinc-300"
            >
              {skill}
            </Text>
          ))}
        </View>
      ) : null}

      {bio ? (
        <Text className="mt-3 text-[15px] leading-6 text-zinc-300">{bio}</Text>
      ) : null}

      {github_username || linkedin_username ? (
        <View className="mt-3 gap-2">
          {github_username ? (
            <ProfileLink
              icon="logo-github"
              text={github_username}
              label="GitHub profilini aç"
              href={`https://github.com/${encodeURIComponent(github_username)}`}
            />
          ) : null}
          {linkedin_username ? (
            <ProfileLink
              icon="logo-linkedin"
              text={linkedin_username}
              label="LinkedIn profilini aç"
              href={`https://www.linkedin.com/in/${encodeURIComponent(linkedin_username)}`}
            />
          ) : null}
        </View>
      ) : null}

      {follow.data ? (
        <View className="mt-4 flex-row gap-5">
          <Text
            className="text-sm text-zinc-500"
            onPress={() => openFollows("followers")}
            accessibilityRole="button"
          >
            <Text className="font-semibold text-white">{follow.data.followers}</Text> takipçi
          </Text>
          <Text
            className="text-sm text-zinc-500"
            onPress={() => openFollows("following")}
            accessibilityRole="button"
          >
            <Text className="font-semibold text-white">{follow.data.following}</Text> takip
          </Text>
        </View>
      ) : null}

      {suspended.data ? (
        <View className="mt-5 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3">
          <Text className="text-sm leading-5 text-zinc-300">
            {isMe
              ? "Organizatörler yazmanı durdurdu. Okumaya devam edebilirsin."
              : "Bu kişinin yazması durduruldu."}
          </Text>
          {isMe ? null : (
            <Text
              onPress={() => lift.mutate()}
              disabled={lift.isPending}
              className="mt-2 text-sm font-semibold text-blue-400"
              accessibilityRole="button"
            >
              {lift.error ? "Açılamadı, tekrar dene" : "Yeniden yazabilsin"}
            </Text>
          )}
        </View>
      ) : null}

      {isMe ? (
        <>
          {isOrganizer ? (
            <ProfileButton
              title={reportCount.data ? `Şikâyetler (${reportCount.data})` : "Şikâyetler"}
              onPress={() => router.push("/reports")}
            />
          ) : null}
          {isOrganizer ? (
            <ProfileButton
              title="Organizatörler"
              onPress={() => router.push("/organizers")}
            />
          ) : null}
          <ProfileButton
            title="Profili düzenle"
            onPress={() => router.push("/edit-profile")}
          />
          <ProfileButton title="Kaydedilenler" onPress={() => router.push("/saved")} />
          <ProfileButton
            title="Hesap ayarları"
            onPress={() => router.push("/account")}
          />
          <SignOutButton />
        </>
      ) : (
        <>
          {follow.data ? (
            <FollowButton userId={userId} followed={follow.data.followedByMe} />
          ) : null}
          {conversation.data ? (
            // Yazamasa da eski mesajları varsa konuşmayı açabilsin
            (conversation.data.status === "no_tie" || conversation.data.status === "off") &&
            !conversation.data.last_message_at ? (
              <Text className="mt-3 text-center text-sm leading-5 text-zinc-500">
                {statusText(conversation.data.status, name)}
              </Text>
            ) : (
              <ProfileButton
                title="Mesaj yaz"
                onPress={() =>
                  router.push({ pathname: "/messages/[id]", params: { id: userId } })
                }
              />
            )
          ) : null}
          <ProfileButton
            title="Şikâyet et ya da engelle"
            onPress={() =>
              router.push({
                pathname: "/report",
                params: { kind: "user", targetId: userId, userId, name },
              })
            }
          />
        </>
      )}
    </View>
  );

  return (
    <PostList
      query={posts}
      header={header}
      emptyTitle="Henüz gönderi yok."
      footer={isMe ? <SiteFooter /> : undefined}
      onRefresh={() =>
        Promise.all([
          profile.refetch(),
          follow.refetch(),
          isMe ? undefined : conversation.refetch(),
          isMe ? reportCount.refetch() : undefined,
        ])
      }
    />
  );
}

function ProfileLink({
  icon,
  text,
  label,
  href,
}: {
  icon: "logo-github" | "logo-linkedin";
  text: string;
  label: string;
  href: `https://${string}`;
}) {
  return (
    <View className="flex-row items-center gap-2">
      <Ionicons name={icon} size={16} color="#878791" />
      <Link
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        accessibilityLabel={label}
        className="shrink text-sm text-blue-400"
      >
        {text}
      </Link>
    </View>
  );
}

function ProfileButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className="mt-3 items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
      accessibilityRole="button"
    >
      <Text className="font-medium text-white">{title}</Text>
    </Pressable>
  );
}

function SignOutButton() {
  return (
    <Pressable
      onPress={() => signOut()}
      className="mt-3 items-center rounded-xl border border-zinc-800 px-6 py-3.5 active:bg-zinc-900"
      accessibilityRole="button"
    >
      <Text className="font-medium text-red-400">Çıkış yap</Text>
    </Pressable>
  );
}
