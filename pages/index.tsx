import { Text } from "@mantine/core";
import type { Props } from "./index.server";

export default function HomePage({ ownerId }: Props) {
  return <Text>{ownerId}</Text>;
}
