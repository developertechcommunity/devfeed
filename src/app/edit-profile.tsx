import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { LoadState } from "@/components/load-state";
import { ScreenHeader } from "@/components/screen-header";
import { SkillPicker } from "@/components/skill-picker";
import { useAuth } from "@/lib/auth";
import {
  githubAvatarUrl,
  pickAvatar,
  removeUploadedAvatar,
  uploadAvatar,
} from "@/lib/avatars";
import { commentKeys } from "@/lib/comments";
import type { PickedPhoto } from "@/lib/photos";
import { postKeys } from "@/lib/posts";
import {
  fetchProfile,
  githubName,
  linkedinName,
  MAX_BIO,
  MAX_HEADLINE,
  MAX_NAME,
  profileKeys,
} from "@/lib/profiles";
import { writeErrorMessage } from "@/lib/safety";
import { addSkill } from "@/lib/skills";
import { supabase } from "@/lib/supabase";
import { useGoBack } from "@/lib/use-go-back";
import { useUnsavedForm } from "@/lib/use-unsaved";
import type { Profile } from "@/types/db";

// GitHub kuralı: harf, rakam ve tek tire; tireyle başlayıp bitemez, en fazla 39 karakter
const GITHUB_PATTERN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const LINKEDIN_PATTERN = /^[^/?#\s]{3,100}$/;

export default function EditProfileScreen() {
  const { user } = useAuth();

  const profile = useQuery({
    queryKey: [...profileKeys.detail(user?.id ?? ""), "form"],
    enabled: Boolean(user),
    // Başka cihazda değişmiş olabilir: bellekteki eski kopya düzenlenmesin
    staleTime: 0,
    gcTime: 0,
    queryFn: () => fetchProfile(user!.id),
  });

  if (!profile.isFetchedAfterMount || !profile.data) {
    return (
      <SafeAreaView className="flex-1 bg-zinc-950">
        <ScreenHeader title="Profili düzenle" />
        <LoadState
          fill
          isLoading={!profile.isFetchedAfterMount}
          error={profile.error}
          errorText="Profil yüklenemedi."
          emptyText="Profil bulunamadı."
          onRetry={() => profile.refetch()}
        />
      </SafeAreaView>
    );
  }

  return <EditProfileForm profile={profile.data} />;
}

function EditProfileForm({ profile }: { profile: Profile }) {
  const goBack = useGoBack();
  const queryClient = useQueryClient();

  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [headline, setHeadline] = useState(profile.headline ?? "");
  const [skills, setSkills] = useState(profile.skills);
  const [skillText, setSkillText] = useState("");
  const [linkedin, setLinkedin] = useState(profile.linkedin_username ?? "");
  const [github, setGithub] = useState(profile.github_username ?? "");

  // picked: galeriden seçilip henüz yüklenmemiş fotoğraf. Yükleme Kaydet'e basınca yapılıyor.
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url);
  const [picked, setPicked] = useState<PickedPhoto | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const leaveFreely = useUnsavedForm(
    displayName, bio, headline, skills, skillText, linkedin, github, avatarUrl, picked?.uri
  );

  const githubUser = githubName(github);
  const githubValid = githubUser === "" || GITHUB_PATTERN.test(githubUser);
  const linkedinUser = linkedinName(linkedin);
  const linkedinValid = linkedinUser === "" || LINKEDIN_PATTERN.test(linkedinUser);

  const save = useMutation({
    mutationFn: async () => {
      const nextAvatarUrl = picked
        ? await uploadAvatar(profile.id, picked)
        : avatarUrl;

      // Boş bırakılan alan silinmiş sayılır
      const { data, error } = await supabase
        .from("profiles")
        .update({
          display_name: displayName.trim() || null,
          bio: bio.trim() || null,
          headline: headline.trim() || null,
          skills: addSkill(skills, skillText),
          github_username: githubUser || null,
          linkedin_username: linkedinUser || null,
          avatar_url: nextAvatarUrl,
        })
        .eq("id", profile.id)
        .select()
        .single();
      if (error) {
        // Profil kaydedilmediyse az önce yüklenen fotoğraf depoda boşuna kalmasın
        if (picked) await removeUploadedAvatar(nextAvatarUrl);
        throw error;
      }
      return data;
    },
    onSuccess: (saved) => {
      if (profile.avatar_url !== saved.avatar_url) {
        removeUploadedAvatar(profile.avatar_url);
      }
      queryClient.setQueryData(profileKeys.detail(saved.id), saved);
      // Gönderi ve yorumlarda da görünen ad değişti
      queryClient.invalidateQueries({ queryKey: postKeys.all });
      queryClient.invalidateQueries({ queryKey: commentKeys.all });
      leaveFreely();
      goBack();
    },
  });

  const canSave = githubValid && linkedinValid && !save.isPending;
  const shownPhoto = picked?.uri ?? avatarUrl;

  async function choosePhoto() {
    setPhotoError(null);
    try {
      const photo = await pickAvatar();
      if (photo) setPicked(photo);
    } catch (error) {
      setPhotoError((error as Error).message);
    }
  }

  function showPhoto(url: string | null) {
    setPhotoError(null);
    setPicked(null);
    setAvatarUrl(url);
  }

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1"
      >
        <View className="flex-row items-center justify-between border-b border-zinc-900 px-4 py-3">
          <Pressable onPress={goBack} hitSlop={8} className="tap" accessibilityRole="button">
            <Text className="text-base text-zinc-400">Vazgeç</Text>
          </Pressable>

          <Pressable
            onPress={() => save.mutate()}
            disabled={!canSave}
            className={`rounded-full px-5 py-2 ${
              canSave ? "bg-blue-600 active:bg-blue-700" : "bg-zinc-800"
            }`}
            accessibilityRole="button"
          >
            {save.isPending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text className="font-semibold text-white">Kaydet</Text>
            )}
          </Pressable>
        </View>

        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-5 px-4 py-6"
          keyboardShouldPersistTaps="handled"
        >
          <View className="items-center">
            <Avatar name={displayName || profile.username} url={shownPhoto} size="lg" />

            <View className="mt-4 flex-row flex-wrap justify-center gap-2">
              <PhotoButton title="Fotoğraf seç" onPress={choosePhoto} />
              {githubUser && githubValid ? (
                <PhotoButton
                  title="GitHub'dan al"
                  onPress={() => showPhoto(githubAvatarUrl(githubUser))}
                />
              ) : null}
              {shownPhoto ? (
                <PhotoButton title="Kaldır" onPress={() => showPhoto(null)} />
              ) : null}
            </View>

            {photoError ? (
              <Text className="mt-2 text-center text-sm text-red-400">{photoError}</Text>
            ) : null}
          </View>

          <View>
            <Text className="mb-2 text-sm text-zinc-400">Görünen ad</Text>
            <TextInput
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-base text-white"
              placeholder={profile.username}
              placeholderTextColor="#878791"
              value={displayName}
              onChangeText={setDisplayName}
              maxLength={MAX_NAME}
              accessibilityLabel="Görünen ad"
            />
          </View>

          <View>
            <Text className="mb-2 text-sm text-zinc-400">Ne yapıyorsun?</Text>
            <TextInput
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-base text-white"
              placeholder="Örn. Mobil geliştirici, öğrenci"
              placeholderTextColor="#878791"
              value={headline}
              onChangeText={setHeadline}
              maxLength={MAX_HEADLINE}
              accessibilityLabel="Ne yapıyorsun?"
            />
          </View>

          <SkillPicker
            skills={skills}
            onChange={setSkills}
            text={skillText}
            onChangeText={setSkillText}
          />

          <View>
            <Text className="mb-2 text-sm text-zinc-400">Hakkında</Text>
            <TextInput
              className="min-h-[110px] rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-base text-white"
              placeholder="Ne üzerinde çalışıyorsun, hangi dilleri kullanıyorsun?"
              placeholderTextColor="#878791"
              textAlignVertical="top"
              multiline
              value={bio}
              onChangeText={setBio}
              maxLength={MAX_BIO}
              accessibilityLabel="Hakkında"
            />
            <Text className="mt-1 text-right text-xs text-zinc-500">
              {bio.length}/{MAX_BIO}
            </Text>
          </View>

          <View>
            <Text className="mb-2 text-sm text-zinc-400">GitHub</Text>
            <TextInput
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-base text-white"
              placeholder="Kullanıcı adın ya da profil bağlantın"
              placeholderTextColor="#878791"
              autoCapitalize="none"
              autoCorrect={false}
              value={github}
              onChangeText={setGithub}
              accessibilityLabel="GitHub"
            />
            {githubValid ? null : (
              <Text className="mt-2 text-sm text-red-400">
                Bu bir GitHub kullanıcı adına benzemiyor.
              </Text>
            )}
          </View>

          <View>
            <Text className="mb-2 text-sm text-zinc-400">LinkedIn</Text>
            <TextInput
              className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-base text-white"
              placeholder="linkedin.com/in/ bağlantın"
              placeholderTextColor="#878791"
              autoCapitalize="none"
              autoCorrect={false}
              value={linkedin}
              onChangeText={setLinkedin}
              accessibilityLabel="LinkedIn"
            />
            {linkedinValid ? null : (
              <Text className="mt-2 text-sm text-red-400">
                LinkedIn profilinin bağlantısını yapıştır.
              </Text>
            )}
          </View>

          <Text className="text-sm text-zinc-500">
            Hepsi isteğe bağlı. Yazdıklarını DevFeed üyelerinin hepsi görebilir.
          </Text>

          {save.error ? (
            <Text className="text-sm text-red-400">
              {writeErrorMessage(save.error, "Profil kaydedilemedi. Tekrar dene.")}
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function PhotoButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className="rounded-lg border border-zinc-800 px-3 py-2 active:bg-zinc-900"
      accessibilityRole="button"
    >
      <Text className="text-sm text-zinc-300">{title}</Text>
    </Pressable>
  );
}
