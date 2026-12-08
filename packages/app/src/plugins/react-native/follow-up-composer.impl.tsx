// CUSTOM(btw-actions): the chat composer's input (dictation, attach, send) for a plugin's own
// prompt, such as /btw's follow-up. Files upload to the daemon like the main composer's.
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { FileText, Paperclip } from "lucide-react-native";
import type { FollowUpComposerProps } from "@getpaseo/plugin/client/react-native";
import type { ComposerAttachment } from "@/attachments/types";
import { getFileTypeLabel } from "@/attachments/file-types";
import { deleteAttachments, persistAttachmentFromFileUri } from "@/attachments/service"; // CUSTOM(btw)
import { AttachmentLabel, AttachmentPill } from "@/components/attachment-pill";
import { uploadFileAttachments } from "@/composer/actions";
import {
  MessageInput,
  type AttachmentMenuItem,
  type ComposerKeyPressEvent,
} from "@/composer/input/input";
import type { ImageAttachment, MessagePayload, TextReplacement } from "@/composer/types";
import { normalizeNativePastedImages, type NativePastedFile } from "@/composer/native-pasted-image";
import { useToast } from "@/contexts/toast-context";
import { useFilePicker } from "@/hooks/use-file-picker";
import { useAppSettings } from "@/hooks/use-settings";
import { useIsDictationReady } from "@/hooks/use-is-dictation-ready";
import {
  useHostRuntimeAgentDirectoryStatus,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { encodeImages } from "@/utils/encode-images";
import { pastedImagesToFiles } from "../client-slash-commands/pasted-images"; // CUSTOM(btw)

type FileAttachment = Extract<ComposerAttachment, { kind: "file" }>;

const ThemedPaperclip = withUnistyles(Paperclip);
const ThemedFileText = withUnistyles(FileText);
const iconForegroundMutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function FollowUpComposer({
  serverId,
  agentId,
  placeholder,
  disabled = false,
  onSubmit,
  onCancel,
}: FollowUpComposerProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const agentDirectoryStatus = useHostRuntimeAgentDirectoryStatus(serverId);
  const isDictationReady = useIsDictationReady({ serverId, isConnected, agentDirectoryStatus });
  const cwd = useSessionStore((state) => state.sessions[serverId]?.agents.get(agentId)?.cwd ?? "");
  const { pickFiles } = useFilePicker();
  const { settings: appSettings } = useAppSettings();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<FileAttachment[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [pendingPastes, setPendingPastes] = useState(0); // CUSTOM(btw)
  const replacementCount = useRef(0);
  const [textReplacement, setTextReplacement] = useState<TextReplacement>({
    kind: "initial",
    key: "initial",
    text: "",
  });

  const handlePickFile = useCallback(async () => {
    if (!client) return;
    try {
      const picked = await pickFiles();
      if (!picked) return;
      setIsUploading(true);
      const uploaded = await uploadFileAttachments({ client, files: picked });
      setFiles((current) => [...current, ...uploaded]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("composer.errors.uploadFailed"));
    } finally {
      setIsUploading(false);
    }
  }, [client, pickFiles, t, toast]);

  // CUSTOM(btw): web and native paste both use the normal file upload path.
  const uploadPastedImages = useCallback(
    (load: () => Promise<ImageAttachment[]>) => {
      if (!client) {
        toast.error(t("composer.errors.daemonClientDisconnected"));
        return;
      }
      setPendingPastes((count) => count + 1);
      void (async () => {
        const images = await load();
        try {
          const encoded = await encodeImages(images);
          const uploaded = await uploadFileAttachments({
            client,
            files: pastedImagesToFiles(images, encoded ?? []),
          });
          setFiles((current) => [...current, ...uploaded]);
        } finally {
          await deleteAttachments(images);
        }
      })()
        .catch((error) => {
          toast.error(error instanceof Error ? error.message : t("composer.errors.uploadFailed"));
        })
        .finally(() => setPendingPastes((count) => count - 1));
    },
    [client, t, toast],
  );

  const handleAddImages = useCallback(
    (images: ImageAttachment[]) => {
      uploadPastedImages(async () => images);
    },
    [uploadPastedImages],
  );

  const handleNativePasteImages = useCallback(
    (pastedFiles: readonly NativePastedFile[]) => {
      uploadPastedImages(async () =>
        Promise.all(
          normalizeNativePastedImages(pastedFiles).map((image) => {
            if (image.source.kind !== "file_uri") throw new Error("Invalid pasted image source.");
            return persistAttachmentFromFileUri({
              uri: image.source.uri,
              mimeType: image.mimeType,
              fileName: image.fileName,
            });
          }),
        ),
      );
    },
    [uploadPastedImages],
  );

  const attachmentMenuItems = useMemo<AttachmentMenuItem[]>(
    () => [
      {
        id: "file",
        label: t("composer.attachments.addFile"),
        icon: <ThemedPaperclip size={ICON_SIZE.md} uniProps={iconForegroundMutedMapping} />,
        onSelect: () => {
          void handlePickFile();
        },
      },
    ],
    [handlePickFile, t],
  );

  const handleSubmit = useCallback(
    (payload: MessagePayload) => {
      const question = payload.text.trim();
      if (!question) return;
      void onSubmit({
        text: question,
        files: files.map((file) => ({
          fileName: file.attachment.fileName,
          mimeType: file.attachment.mimeType,
          path: file.attachment.path,
        })),
      });
      setText("");
      setFiles([]);
      replacementCount.current += 1;
      setTextReplacement({ kind: "replace", key: `sent-${replacementCount.current}`, text: "" });
    },
    [files, onSubmit],
  );

  const handleKeyPress = useCallback(
    (event: ComposerKeyPressEvent) => {
      if (event.key !== "Escape" || !onCancel) return false;
      event.preventDefault();
      onCancel();
      return true;
    },
    [onCancel],
  );

  const removeFile = useCallback(
    (id: string) => setFiles((current) => current.filter((file) => file.attachment.id !== id)),
    [],
  );
  const attachmentSlot = useMemo(
    () =>
      files.length > 0 ? (
        <View style={styles.tray}>
          {files.map((file) => (
            <FilePill key={file.attachment.id} file={file} onRemove={removeFile} />
          ))}
        </View>
      ) : null,
    [files, removeFile],
  );

  return (
    <MessageInput
      value={text}
      onChangeText={setText}
      onSubmit={handleSubmit}
      sendShortcut={appSettings.sendShortcut}
      attachments={files}
      cwd={cwd}
      attachmentMenuItems={attachmentMenuItems}
      client={client}
      isReadyForDictation={isDictationReady}
      placeholder={placeholder}
      autoFocus
      autoFocusKey={`follow-up:${serverId}:${agentId}`}
      disabled={disabled}
      isSubmitLoading={isUploading || pendingPastes > 0}
      onAddImages={handleAddImages}
      onPasteImages={handleNativePasteImages}
      defaultSendBehavior="interrupt"
      onKeyPress={handleKeyPress}
      attachmentSlot={attachmentSlot}
      textReplacement={textReplacement}
    />
  );
}

const fileIcon = <ThemedFileText size={ICON_SIZE.sm} uniProps={iconForegroundMutedMapping} />;

function noop() {}

function FilePill({ file, onRemove }: { file: FileAttachment; onRemove(id: string): void }) {
  const { t } = useTranslation();
  const { id, fileName } = file.attachment;
  const handleRemove = useCallback(() => onRemove(id), [id, onRemove]);
  return (
    <AttachmentPill
      onOpen={noop}
      onRemove={handleRemove}
      openAccessibilityLabel={fileName}
      removeAccessibilityLabel={t("composer.attachments.removeFile")}
    >
      <AttachmentLabel
        icon={fileIcon}
        title={fileName}
        subtitle={getFileTypeLabel(fileName) ?? t("message.attachments.file")}
      />
    </AttachmentPill>
  );
}

const styles = StyleSheet.create((theme) => ({
  tray: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
}));
