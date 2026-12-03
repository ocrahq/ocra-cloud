import ChevronDown from "lucide-react/icons/chevron-down";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@/components/ui/menu";
import { parseModelId } from "../../../src/shared/index.js";
import { ProviderLogo } from "../provider-logo.js";
import { useProviders } from "../ui.js";

const ACRONYMS = new Set(["gpt", "glm", "oss", "ai"]);

/**
 * A model's id as a reader says it: "ocra-anthropic/claude-sonnet-5-5" as
 * "Claude Sonnet 5.5". Version numbers split by dashes are joined by a dot;
 * long numbers (dates) are left as they are.
 */
export function modelTitle(id: string): string {
  const raw = parseModelId(id)?.model ?? id;
  const words: string[] = [];
  for (const part of raw.slice(raw.lastIndexOf("/") + 1).split(/[-_\s]+/)) {
    if (!part) continue;
    const last = words.at(-1);
    if (last && /^\d{1,2}$/.test(part) && /(^|\D)\d{1,2}$/.test(last)) {
      words[words.length - 1] = `${last}.${part}`;
      continue;
    }
    words.push(
      ACRONYMS.has(part.toLowerCase())
        ? part.toUpperCase()
        : part[0]?.toUpperCase() + part.slice(1),
    );
  }
  return words.join(" ") || id;
}

function ModelMark(props: { id: string }) {
  const providers = useProviders();
  const parsed = parseModelId(props.id);
  if (!parsed?.provider) return null;
  const label = providers?.find((p) => p.name === parsed.provider)?.label ?? parsed.provider;
  return <ProviderLogo name={parsed.provider} label={label} model={parsed.model} size={18} />;
}

/** The model a question goes to: its provider's mark and its name, a menu of the others when there are some. */
export function ModelPicker(props: {
  models: readonly string[];
  value: string;
  disabled?: boolean;
  onChange: (model: string) => void;
}) {
  const shown = (
    <>
      <ModelMark id={props.value} />
      <span className="chat-model-name">{modelTitle(props.value)}</span>
    </>
  );
  if (props.models.length < 2) {
    return (
      <span className="chat-model" title={props.value}>
        {shown}
      </span>
    );
  }
  return (
    <Menu>
      <MenuTrigger
        className="chat-model is-picker"
        aria-label={`Model to ask: ${modelTitle(props.value)}`}
        disabled={props.disabled}
      >
        {shown}
        <ChevronDown size={14} aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start" side="top" className="chat-menu">
        <MenuGroup>
          <MenuGroupLabel>Model</MenuGroupLabel>
          <MenuRadioGroup value={props.value} onValueChange={(m) => props.onChange(String(m))}>
            {props.models.map((m) => (
              <MenuRadioItem key={m} value={m} title={m}>
                <ModelMark id={m} />
                {modelTitle(m)}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
