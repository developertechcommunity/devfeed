import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Field } from "@/components/form-field";
import { SkillPicker } from "@/components/skill-picker";
import { useAuth } from "@/lib/auth";
import { COMMUNITY_NAME } from "@/lib/community";
import { joinByCode } from "@/lib/events";
import { MAX_HEADLINE, MAX_NAME } from "@/lib/profiles";
import { addSkill } from "@/lib/skills";
import { supabase } from "@/lib/supabase";
import { afterSignIn, finishWelcome } from "@/lib/welcome";

// Kayıttan sonra bir kez açılır. Hepsi isteğe bağlı, tamamı geçilebilir.
export default function WelcomeScreen() {
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [headline, setHeadline] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [skillText, setSkillText] = useState("");
  const [code, setCode] = useState("");
  const invitedToEvent = afterSignIn.peek()?.startsWith("/event/") ?? false;

  const save = useMutation({
    mutationFn: async () => {
      const allSkills = addSkill(skills, skillText);
      if (name.trim() || headline.trim() || allSkills.length) {
        const { error } = await supabase
          .from("profiles")
          .update({
            display_name: name.trim() || null,
            headline: headline.trim() || null,
            skills: allSkills,
          })
          .eq("id", user!.id);
        if (error) throw new Error("Profilin kaydedilemedi. Tekrar dene.");
      }
      if (code.trim()) afterSignIn.set(`/event/${await joinByCode(code)}`);
      await finishWelcome();
    },
  });
  const skip = useMutation({ mutationFn: finishWelcome });

  const isPending = save.isPending || skip.isPending;
  const error = save.error ?? skip.error;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="gap-6 px-6 pb-10 pt-8"
          keyboardShouldPersistTaps="handled"
        >
          <View>
            <Text className="text-3xl font-bold text-white" accessibilityRole="header">
              Hoş geldin
            </Text>
            <Text className="mt-2 text-base leading-6 text-zinc-400">
              {COMMUNITY_NAME} üyeleri seni tanısın. Hepsi isteğe bağlı, profilinden sonra da
              değiştirebilirsin.
            </Text>
          </View>

          <Field label="Adın" value={name} onChangeText={setName} maxLength={MAX_NAME} />
          <Field
            label="Ne yapıyorsun?"
            placeholder="Örn. Mobil geliştirici, öğrenci"
            value={headline}
            onChangeText={setHeadline}
            maxLength={MAX_HEADLINE}
          />
          <SkillPicker
            skills={skills}
            onChange={setSkills}
            text={skillText}
            onChangeText={setSkillText}
          />
          <Field
            label="Etkinlik kodu"
            placeholder="Varsa yaz, sohbeti açalım"
            autoCapitalize="characters"
            autoCorrect={false}
            value={code}
            onChangeText={setCode}
            maxLength={40}
          >
            {invitedToEvent ? (
              <Text className="mt-2 text-sm text-zinc-400">
                Kod yazmazsan davet edildiğin etkinliğin sayfası açılacak.
              </Text>
            ) : null}
          </Field>

          {error ? <Text className="text-sm text-red-400">{error.message}</Text> : null}

          <View className="gap-3">
            <Pressable
              onPress={() => save.mutate()}
              disabled={isPending}
              className="items-center rounded-xl bg-blue-600 py-4 active:bg-blue-700"
              accessibilityRole="button"
            >
              {save.isPending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text className="text-base font-semibold text-white">Devam et</Text>
              )}
            </Pressable>
            <Pressable
              onPress={() => skip.mutate()}
              disabled={isPending}
              className="items-center rounded-xl py-4 active:bg-zinc-900"
              accessibilityRole="button"
            >
              <Text className="text-base font-medium text-zinc-400">Şimdilik geç</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
