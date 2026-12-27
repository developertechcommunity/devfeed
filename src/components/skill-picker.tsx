import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, TextInput, View } from "react-native";

import { addSkill, MAX_SKILL_LENGTH, MAX_SKILLS, splitSkills, suggestSkills } from "@/lib/skills";

type Props = {
  skills: string[];
  onChange: (skills: string[]) => void;
  // Yazılıp henüz eklenmemiş olan. Formda duruyor ki kaydederken o da eklensin.
  text: string;
  onChangeText: (text: string) => void;
};

// Teknoloji ekleme alanı: önerilerden seçilir ya da yazılıp Enter'a veya virgüle basılır
export function SkillPicker({ skills, onChange, text, onChangeText }: Props) {
  const isFull = skills.length >= MAX_SKILLS;

  function add(value: string) {
    onChange(addSkill(skills, value));
    onChangeText("");
  }

  function handleText(value: string) {
    const next = splitSkills(skills, value);
    if (next.skills !== skills) onChange(next.skills);
    onChangeText(next.rest);
  }

  return (
    <View>
      <Text className="mb-2 text-sm text-zinc-400">Teknolojiler</Text>

      {skills.length ? (
        <View className="mb-3 flex-row flex-wrap gap-2">
          {skills.map((skill) => (
            <Pressable
              key={skill}
              onPress={() => onChange(skills.filter((item) => item !== skill))}
              className="flex-row items-center gap-1.5 rounded-full bg-blue-600 py-2 pl-3.5 pr-2.5 active:bg-blue-700"
              accessibilityRole="button"
              accessibilityLabel={`${skill} teknolojisini kaldır`}
            >
              <Text className="shrink text-sm font-medium text-white">{skill}</Text>
              <Ionicons name="close" size={16} color="#fff" />
            </Pressable>
          ))}
        </View>
      ) : null}

      {isFull ? (
        <Text className="text-sm text-zinc-400">
          {`En fazla ${MAX_SKILLS} teknoloji eklenebilir.`}
        </Text>
      ) : (
        <>
          <View className="flex-row items-center gap-2">
            <TextInput
              className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-4 text-base text-white"
              placeholder="Örn. React, Go"
              placeholderTextColor="#878791"
              accessibilityLabel="Teknoloji ekle"
              autoCorrect={false}
              maxLength={MAX_SKILL_LENGTH}
              returnKeyType="done"
              submitBehavior="submit"
              value={text}
              onChangeText={handleText}
              onSubmitEditing={() => add(text)}
            />
            {text.trim() ? (
              <Pressable
                onPress={() => add(text)}
                className="rounded-xl border border-zinc-800 px-4 py-4 active:bg-zinc-900"
                accessibilityRole="button"
              >
                <Text className="font-semibold text-blue-400">Ekle</Text>
              </Pressable>
            ) : null}
          </View>
          <View className="mt-3 flex-row flex-wrap gap-2">
            {suggestSkills(skills, text).map((skill) => (
              <Pressable
                key={skill}
                onPress={() => add(skill)}
                className="rounded-full border border-zinc-800 px-3.5 py-2 active:bg-zinc-900"
                accessibilityRole="button"
                accessibilityLabel={`${skill} ekle`}
              >
                <Text className="text-sm text-zinc-300">{skill}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );
}
