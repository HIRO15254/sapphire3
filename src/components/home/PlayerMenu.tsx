import {
  ActionIcon,
  Alert,
  Button,
  Divider,
  Group,
  Input,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { action } from "@void/react";
import { useActionState } from "react";
import { actionErrorMessage } from "../../lib/action-error";
import { attempt } from "../../lib/attempt";
import { formString } from "../../lib/form-data";
import type { TablePlayer } from "../../shared/types";
import { Sheet } from "../Sheet";
import { SubmitButton } from "../SubmitButton";

function RenameForm({ player, onDone }: { player: TablePlayer; onDone: () => void }) {
  const [state, submit] = useActionState(
    async (_previous: { error: string | null; name: string }, data: FormData) => {
      const name = formString(data, "name");
      const result = await attempt(() =>
        action("/?renamePlayer", {
          data: {
            playerId: player.playerId,
            expectedVersion: player.playerVersion,
            name: name.trim() || null,
          },
        }),
      );
      if (!result.ok) {
        // 競合しても入力は消さない。
        return { error: actionErrorMessage(result.error), name };
      }
      onDone();
      return { error: null, name };
    },
    { error: null, name: player.name ?? "" },
  );
  return (
    <form action={submit}>
      <Stack gap="md">
        {state.error && <Alert color="red">{state.error}</Alert>}
        <TextInput
          name="name"
          label="Name"
          description="Leave empty to use Anonymous"
          placeholder="Name"
          defaultValue={state.name}
          maxLength={100}
        />
        <SubmitButton fullWidth>Rename</SubmitButton>
      </Stack>
    </form>
  );
}

/** 席の移動先。空いている席の番号を並べ、押すとすぐ移る。 */
function SeatChoices({
  seats,
  onChoose,
}: {
  seats: Array<number>;
  onChoose: (seat: number) => void;
}) {
  return (
    <Input.Wrapper label="Move seat" labelElement="div" size="md">
      {seats.length === 0 ? (
        <Text size="sm">No empty seats.</Text>
      ) : (
        <Group gap="xs" mt={4}>
          {seats.map((seat) => (
            <ActionIcon
              key={seat}
              variant="default"
              size="xl"
              radius="xl"
              fw={700}
              fz="md"
              aria-label={`Move to seat ${seat}`}
              onClick={() => onChoose(seat)}
            >
              {seat}
            </ActionIcon>
          ))}
        </Group>
      )}
    </Input.Wrapper>
  );
}

/** 卓の人物のシートの「…」から開く操作（名前の変更・席の移動・退卓）。人物のシートの上に重ねて開く。 */
export function PlayerMenu({
  opened,
  onClose,
  player,
  freeSeats,
  onMove,
  onLeave,
}: {
  opened: boolean;
  onClose: () => void;
  player: TablePlayer | undefined;
  /** 空いている席（移動先） */
  freeSeats: Array<number>;
  onMove: (player: TablePlayer, seat: number) => void;
  onLeave: (player: TablePlayer) => void;
}) {
  return (
    <Sheet stacked opened={opened && player !== undefined} onClose={onClose} title="Player actions">
      {player && (
        <Stack gap="md">
          <RenameForm key={player.playerId} player={player} onDone={onClose} />
          <Divider />
          <SeatChoices seats={freeSeats} onChoose={(seat) => onMove(player, seat)} />
          <Divider />
          <Button variant="default" fullWidth onClick={() => onLeave(player)}>
            Leave
          </Button>
        </Stack>
      )}
    </Sheet>
  );
}

/** 席の一覧で自分の席を押したときの操作（席の移動・席を空ける）。 */
export function SelfMenu({
  opened,
  onClose,
  seat,
  freeSeats,
  onMove,
  onLeave,
}: {
  opened: boolean;
  onClose: () => void;
  /** 自分の席。閉じる動きの間は null になりうる */
  seat: number | null;
  freeSeats: Array<number>;
  onMove: (seat: number) => void;
  onLeave: () => void;
}) {
  return (
    <Sheet opened={opened} onClose={onClose} title={seat === null ? "Hero" : `Seat ${seat} (Hero)`}>
      <Stack gap="md">
        <SeatChoices seats={freeSeats} onChoose={onMove} />
        <Divider />
        <Button variant="default" fullWidth onClick={onLeave}>
          Leave seat
        </Button>
      </Stack>
    </Sheet>
  );
}
