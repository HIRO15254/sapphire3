import { EditNotePage } from "../../../../src/components/notes/EditNotePage";
import type { Props } from "./[noteId].server";

export default function Page(props: Props) {
  return <EditNotePage {...props} />;
}
