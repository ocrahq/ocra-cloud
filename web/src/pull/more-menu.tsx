import Ellipsis from "lucide-react/icons/ellipsis";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import type {
  CodePlatformKind,
  PullActionOutcome,
  PullOpenness,
} from "../../../src/shared/index.js";
import { PLATFORM_NAME, PULL_NOUN } from "../platform-names.js";
import { usePullDraft } from "./draft-toggle.js";
import { type Generate, GenerateItems } from "./generate-box.js";
import { TitleDrawer, useOpenClose } from "./pull-details.js";

type Pull = { platform: CodePlatformKind; repo: string; number: number };

/** What is done to a pull request now and then, behind one button so the head keeps the next step alone: its title, a step back to a draft, closing or reopening it. */
export function PullMoreMenu(props: {
  pull: Pull;
  /** The title as the page read it; null where it cannot be edited. */
  title: string | null;
  state: PullOpenness;
  /** The pull request on its platform. */
  url?: string | null;
  /** Set while reviewing is not the head's step: it waits here. */
  onReview?: (() => void) | undefined;
  /** What ocra can write for the head, on a server that runs ocra. */
  generate?: Generate | undefined;
  onDone: (what: "Draft" | "Title" | "State", o: PullActionOutcome) => void;
}) {
  const { pull, onDone } = props;
  const [titling, setTitling] = useState(false);
  const draft = usePullDraft(pull, (o) => onDone("Draft", o));
  const openness = useOpenClose(pull, props.state, (o) => onDone("State", o));
  const open = props.state === "open";
  const canTitle = open && props.title !== null;
  const canDraft = open && draft.draft === false;
  return (
    <>
      <Menu>
        <MenuTrigger
          render={<Button variant="ghost" size="icon" loading={draft.busy || openness.busy} />}
          aria-label="More actions"
        >
          <Ellipsis size={16} aria-hidden="true" />
        </MenuTrigger>
        <MenuPopup align="end">
          {props.onReview && <MenuItem onClick={props.onReview}>Review changes</MenuItem>}
          {props.url && (
            <MenuItem render={<a href={props.url} target="_blank" rel="noopener noreferrer" />}>
              Open on {PLATFORM_NAME[pull.platform]}
            </MenuItem>
          )}
          {(props.onReview || props.url) && <MenuSeparator />}
          {canTitle && <MenuItem onClick={() => setTitling(true)}>Edit title</MenuItem>}
          {canDraft && <MenuItem onClick={() => void draft.flip()}>Convert to draft</MenuItem>}
          {(canTitle || canDraft) && props.generate?.enrolled && <MenuSeparator />}
          {props.generate && <GenerateItems generate={props.generate} />}
          {(canTitle || canDraft || props.generate?.enrolled) && <MenuSeparator />}
          <MenuItem
            {...(open && { variant: "destructive" as const })}
            onClick={() => void openness.flip()}
          >
            {open ? "Close" : "Reopen"} {PULL_NOUN[pull.platform].toLowerCase()}
          </MenuItem>
        </MenuPopup>
      </Menu>
      {titling && props.title !== null && (
        <TitleDrawer
          pull={pull}
          title={props.title}
          onClose={() => setTitling(false)}
          onDone={(o) => onDone("Title", o)}
        />
      )}
    </>
  );
}
