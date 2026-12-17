import { NewNotePage } from "../../../../src/components/notes/NewNotePage";
import type { Props } from "./new.server";

export default function Page(props: Props) {
  return <NewNotePage {...props} />;
}
