/**
 * Personal details: photo, name, phone number, marketing preference.
 * Everything here is the signed-in person's own — the backend takes no account id.
 */
import React, { useEffect, useState } from "react";
import { Image, Platform, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useMutation } from "convex/react";
import { api, type Id } from "../lib/api";
import { useSession } from "../lib/auth";
import { errorMessage } from "../lib/errors";
import { useTheme } from "../theme/theme";
import { useT } from "../lib/i18n";
import { LoadingBlock, SignInPrompt } from "../components/Gate";
import { Field, Notice, TextLink, ToggleRow } from "../components/forms";
import { PageHeader } from "../components/PageHeader";
import { Body, Button, Card, Heading } from "../components/ui";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** Ask the browser for one image file (web only; the phone build brings its own picker). */
function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = PHOTO_TYPES.join(",");
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export default function Account() {
  const t = useTheme();
  const { t: tr } = useT();
  const session = useSession();
  const me = session.user;
  const updateProfile = useMutation(api.users.updateProfile);
  const generateUploadUrl = useMutation(api.storage.generateUploadUrl);
  const registerFile = useMutation(api.storage.register);
  const setAvatar = useMutation(api.users.setAvatar);
  const removeAvatar = useMutation(api.users.removeAvatar);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [marketing, setMarketing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Fill the form once, when the account arrives.
  useEffect(() => {
    if (me === null || loaded) return;
    setName(me.name ?? "");
    setPhone(me.phone ?? "");
    setMarketing(me.marketingOptIn);
    setLoaded(true);
  }, [me, loaded]);

  const locked = me?.isDemo === true;
  // The server keeps a phone number without spaces or punctuation; compare like with like.
  const cleanPhone = phone.replace(/[\s().-]/g, "");
  const dirty = me !== null && (name.trim() !== (me.name ?? "") || cleanPhone !== (me.phone ?? "") || marketing !== me.marketingOptIn);

  const save = async () => {
    if (saving || me === null) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await updateProfile({
        name: name.trim() !== (me.name ?? "") ? name.trim() : undefined,
        phone: cleanPhone !== (me.phone ?? "") ? (cleanPhone === "" ? null : cleanPhone) : undefined,
        marketingOptIn: marketing !== me.marketingOptIn ? marketing : undefined,
      });
      setSaved(true);
    } catch (cause) {
      setError(errorMessage(tr, cause));
    } finally {
      setSaving(false);
    }
  };

  const changePhoto = async () => {
    if (photoBusy) return;
    const file = await pickImage();
    if (file === null) return;
    setError(null);
    if (!PHOTO_TYPES.includes(file.type)) return setError(tr("ac_fileType"));
    if (file.size > PHOTO_MAX_BYTES) return setError(tr("ac_fileTooLarge"));
    setPhotoBusy(true);
    try {
      const upload = await generateUploadUrl({ purpose: "avatar" });
      const response = await fetch(upload.url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
      if (!response.ok) throw new Error("upload failed");
      const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
      // The server checks the file's real type and size before it can be used.
      await registerFile({ storageId, purpose: "avatar" });
      await setAvatar({ storageId });
    } catch (cause) {
      setError(errorMessage(tr, cause));
    } finally {
      setPhotoBusy(false);
    }
  };

  const dropPhoto = async () => {
    if (photoBusy) return;
    setPhotoBusy(true);
    setError(null);
    try {
      await removeAvatar({});
    } catch (cause) {
      setError(errorMessage(tr, cause));
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.surface.page }}>
      <PageHeader title={tr("ac_personal")} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 48, gap: 16 }} showsVerticalScrollIndicator={false}>
        {session.status === "loading" ? <LoadingBlock /> : null}
        {session.status === "signedOut" ? <SignInPrompt icon="person-outline" body={tr("g_profile")} returnTo="/account" /> : null}
        {me !== null ? (
          <>
            {locked ? <Notice tone="info">{tr("ac_demoLocked")}</Notice> : null}

            <Card style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              <View style={{ width: 72, height: 72, borderRadius: 999, backgroundColor: t.colors.surface.lavender, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                {me.avatarUrl ? <Image source={{ uri: me.avatarUrl }} style={{ width: 72, height: 72 }} resizeMode="cover" accessibilityLabel="Your photo" /> : <Ionicons name="person" size={34} color={t.colors.accent.plum} />}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Heading level={3}>{me.name ?? "Traveller"}</Heading>
                {Platform.OS === "web" && !locked ? (
                  <View style={{ flexDirection: "row", gap: 16, flexWrap: "wrap" }}>
                    <TextLink align="left" label={tr("ac_changePhoto")} onPress={changePhoto} disabled={photoBusy} />
                    {me.avatarStorageId !== null ? <TextLink align="left" label={tr("ac_removePhoto")} onPress={dropPhoto} disabled={photoBusy} /> : null}
                  </View>
                ) : null}
              </View>
            </Card>

            <Field label={tr("ac_name")} icon="person-outline" value={name} onChangeText={(value) => { setName(value); setSaved(false); }} editable={!locked} autoCapitalize="words" autoComplete="name" maxLength={80} />
            <Field
              label={tr("ac_phone")}
              icon="call-outline"
              value={phone}
              onChangeText={(value) => {
                setPhone(value);
                setSaved(false);
              }}
              editable={!locked}
              hint={tr("ac_phoneHint")}
              keyboardType="phone-pad"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+351 912 345 678"
            />
            <Card>
              <ToggleRow label={tr("ac_marketing")} value={marketing} onChange={(value) => { setMarketing(value); setSaved(false); }} disabled={locked} />
            </Card>

            {error ? <Notice tone="error">{error}</Notice> : null}
            {saved ? <Notice tone="success">{tr("ac_saved")}</Notice> : null}
            <Button label={tr("save")} icon="checkmark" onPress={save} loading={saving} disabled={!dirty || locked || name.trim() === ""} />
            <Body size="caption" style={{ textAlign: "center" }}>
              {tr("ac_emailAddress")}: {me.email ?? "—"}
            </Body>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
