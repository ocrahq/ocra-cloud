import ChevronDown from "lucide-react/icons/chevron-down";
import Flag from "lucide-react/icons/flag";
import GitPullRequest from "lucide-react/icons/git-pull-request";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@/components/ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import type {
  CodePlatformKind,
  PullChatMessageView,
  PullChatRequest,
  PullFindingView,
} from "../../../src/shared/index.js";
import { Dock } from "../dock.js";
import { EyesMark } from "../eyes.js";
import { Chat } from "../review-chat/chat.js";
import { SeverityMark } from "../severity.js";
import { KeyCaps } from "../shortcuts/keys.js";
import { ASK_KEY } from "./commands.js";
import { FileTypeIcon } from "./file-icon.js";

// "Ask ocra" on a pull request's page, in a drawer opened from its head: about
// the whole pull request, one of its open findings, or one of its files.

type Pull = { platform: CodePlatformKind; repo: string; number: number };

type About = { pull: Pull; findings: readonly PullFindingView[]; files: readonly string[] };

export function AskOcraButton(props: { open: boolean; onToggle: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            className="ask-ocra"
            aria-expanded={props.open}
            aria-keyshortcuts={ASK_KEY}
            onClick={(e) => {
              // Safari leaves a clicked button unfocused; the panel gives focus back to what had it.
              e.currentTarget.focus();
              props.onToggle();
            }}
          />
        }
      >
        <EyesMark size={20} className="ask-mark" />
        Ask ocra
      </TooltipTrigger>
      <TooltipPopup>
        Ask about this pull request
        <KeyCaps keys={ASK_KEY} className="tip-key" />
      </TooltipPopup>
    </Tooltip>
  );
}

export function AskOcraDrawer(props: About & { onClose: () => void }) {
  return (
    <Dock title="Ask ocra" onClose={props.onClose}>
      <PullChat pull={props.pull} findings={props.findings} files={props.files} />
    </Dock>
  );
}

function PullChat(props: About) {
  const { platform, repo, number } = props.pull;
  const query = new URLSearchParams({ platform, repo, number: String(number) });
  const [about, setAbout] = useState("");
  const [kind, value] = [about.slice(0, about.indexOf(":")), about.slice(about.indexOf(":") + 1)];
  const extra: Omit<PullChatRequest, "message" | "model"> = {
    ...props.pull,
    ...(kind === "finding" ? { finding: value } : {}),
    ...(kind === "file" ? { file: value } : {}),
  };
  const byId = new Map(props.findings.map((f) => [f.id, f]));
  const labelOf = (m: PullChatMessageView) => {
    if (m.finding) {
      const finding = byId.get(m.finding);
      return finding ? <AboutLabel finding={finding} /> : <AboutLabel gone />;
    }
    return m.file ? <AboutLabel file={m.file} /> : null;
  };
  return (
    <Chat<PullChatMessageView>
      read={`/pulls/chat?${query}`}
      ask="/pulls/chat"
      extra={extra}
      subject="this pull request"
      placeholder={
        kind === "finding"
          ? "Ask about this finding"
          : kind === "file"
            ? "Ask about this file"
            : "Ask about this pull request"
      }
      labelOf={labelOf}
      bare
      context={
        <AboutPicker
          value={about}
          onChange={setAbout}
          findings={props.findings}
          files={props.files}
          finding={kind === "finding" ? byId.get(value) : undefined}
          file={kind === "file" ? value : undefined}
        />
      }
    />
  );
}

/** What a question was or will be about: the pull request, a finding with its severity, or a file with its type. */
function AboutLabel(props: {
  finding?: PullFindingView | undefined;
  file?: string | undefined;
  /** A finding no longer open: fixed, dismissed, or of an earlier head. */
  gone?: boolean;
}) {
  if (props.gone)
    return (
      <>
        <Flag size={14} aria-hidden="true" />
        <span className="chat-about-text">A finding no longer open</span>
      </>
    );
  if (props.finding)
    return (
      <>
        <SeverityMark severity={props.finding.severity} />
        <span className="chat-about-text">{props.finding.title}</span>
      </>
    );
  if (props.file)
    return (
      <>
        <FileTypeIcon name={props.file} />
        <span className="chat-about-text" title={props.file}>
          {props.file.slice(props.file.lastIndexOf("/") + 1)}
        </span>
      </>
    );
  return (
    <>
      <GitPullRequest size={14} aria-hidden="true" />
      <span className="chat-about-text">This pull request</span>
    </>
  );
}

function AboutPicker(props: {
  value: string;
  onChange: (value: string) => void;
  findings: readonly PullFindingView[];
  files: readonly string[];
  finding: PullFindingView | undefined;
  file: string | undefined;
}) {
  const name = props.finding
    ? `Finding: ${props.finding.title}`
    : props.file
      ? `File: ${props.file}`
      : "This pull request";
  return (
    <Menu>
      <MenuTrigger className="chat-about" aria-label={`What the question is about: ${name}`}>
        <AboutLabel finding={props.finding} file={props.file} />
        <ChevronDown size={14} aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start" side="top" className="chat-menu chat-about-menu">
        <MenuRadioGroup value={props.value} onValueChange={(v) => props.onChange(String(v))}>
          <MenuRadioItem value="">
            <AboutLabel />
          </MenuRadioItem>
          {props.findings.length > 0 && (
            <MenuGroup>
              <MenuGroupLabel>Open findings</MenuGroupLabel>
              {props.findings.map((f) => (
                <MenuRadioItem key={f.id} value={`finding:${f.id}`}>
                  <AboutLabel finding={f} />
                </MenuRadioItem>
              ))}
            </MenuGroup>
          )}
          {props.files.length > 0 && (
            <MenuGroup>
              <MenuGroupLabel>Files</MenuGroupLabel>
              {props.files.map((path) => (
                <MenuRadioItem key={path} value={`file:${path}`} title={path}>
                  <FileTypeIcon name={path} />
                  <span className="chat-about-text">{path}</span>
                </MenuRadioItem>
              ))}
            </MenuGroup>
          )}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
