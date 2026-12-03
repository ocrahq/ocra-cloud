import FileDiff from "lucide-react/icons/file-diff";
import MessageSquare from "lucide-react/icons/message-square";
import { Button } from "@/components/ui/button";
import { count } from "../format.js";

export const THREADS_ID = "threads";

/** On one column, the code and the open threads are far down the page: a way straight to each. */
export function PullJumps(props: { files: number; threads: { resolved: boolean }[] }) {
  const open = props.threads.filter((t) => !t.resolved).length;
  return (
    <nav className="pull-jumps" aria-label="On this page">
      <Button
        variant="outline"
        render={<a href="#code" aria-label={`View changes, ${count(props.files, "file")}`} />}
      >
        <FileDiff aria-hidden="true" />
        View changes
        <span className="subtle">{props.files}</span>
      </Button>
      {open > 0 && (
        <Button
          variant="outline"
          render={<a href={`#${THREADS_ID}`} aria-label={`Open threads, ${open} open`} />}
        >
          <MessageSquare aria-hidden="true" />
          Open threads
          <span className="subtle">{open}</span>
        </Button>
      )}
    </nav>
  );
}
