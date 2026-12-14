import { Text } from "@mantine/core";
import type { Props } from "./index.server";

export default function HomePage({ userId }: Props) {
  return <Text>{userId}</Text>;
}
