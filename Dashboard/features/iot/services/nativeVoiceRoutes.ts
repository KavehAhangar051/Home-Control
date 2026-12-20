import type { Macro, Segment, VoiceCommand } from "../hooks/store/types";
import { isReadOnlyInputType } from "../utils/analogInput";
import { isAnalogOutputType } from "../utils/analogOutput";
import { isVoicePhraseNegated, isVoiceStatusQuestion } from "../utils/voiceIntentMatching";

interface RouteAction {
  pin: string;
  state: boolean;
  timer?: number;
}

/** Compile only authorized, stateless digital writes. Never partially execute a composite command. */
export function buildNativeVoiceRoutes(
  segments: Segment[],
  groups: string[],
  macros: Macro[],
  commands: VoiceCommand[],
) {
  const routes: Array<{ phrase: string; actions: RouteAction[] }> = [];
  const outputs = new Map<string, Segment>();

  for (const segment of segments) {
    if (
      segment.type === "placeholder" ||
      isReadOnlyInputType(segment.type) ||
      isAnalogOutputType(segment.type) ||
      !/^(0|[1-9]\d{0,2})$/.test(segment.pin) ||
      Number(segment.pin) > 127
    )
      continue;
    outputs.set(segment.pin, segment);
  }

  const add = (phrase: string, actions: RouteAction[]) => {
    if (
      !phrase.trim() ||
      !actions.length ||
      new Set(actions.map((a) => a.pin)).size !== actions.length ||
      isVoicePhraseNegated(phrase) ||
      isVoiceStatusQuestion(phrase)
    )
      return;
    routes.push({ phrase, actions });
  };

  const action = (segment: Segment, state: boolean): RouteAction => ({
    pin: segment.pin,
    state,
    timer: segment.auto_off,
  });

  const addPower = (name: string, members: Segment[]) => {
    if (!name.trim() || !members.length || members.some((s) => !outputs.has(s.pin))) return;

    for (const state of [true, false]) {
      const verb = state ? "روشن" : "خاموش";
      const actions = members.map((s) => action(s, state));
      add(`${name} ${verb}`, actions);
      add(`${name} ${verb} کن`, actions);
      add(`${name} رو ${verb} کن`, actions);
      add(`${name} را ${verb} کن`, actions);
      add(`${verb} کن ${name}`, actions);
    }
  };

  for (const segment of outputs.values()) addPower(segment.title, [segment]);

  for (const group of groups)
    addPower(
      group,
      segments.filter((s) => s.group.trim() === group),
    );

  const macroActions = new Map<string, RouteAction[]>();

  for (const macro of macros) {
    const actions: RouteAction[] = [];

    for (const item of macro.actions) {
      const segment = outputs.get(item.targetPin);

      if (
        !segment ||
        item.actionKind === "http" ||
        item.condition?.enabled ||
        item.conditions?.some((c) => c.enabled) ||
        item.powerToggle ||
        item.targetValue != null ||
        item.analogMode ||
        (item.actionOn !== true && item.actionOn !== false)
      )
        break;
      actions.push(action(segment, item.actionOn));
    }

    if (actions.length !== macro.actions.length || !actions.length) continue;
    macroActions.set(macro.id, actions);
    add(`${macro.title} را اجرا کن`, actions);
    add(`${macro.title} اجرا کن`, actions);
  }

  for (const command of commands) {
    const actions: RouteAction[] = [];
    let valid = true;

    for (const item of command.actions) {
      const segment = item.targetPin ? outputs.get(item.targetPin) : undefined;
      const nested = item.targetMacro ? macroActions.get(item.targetMacro) : undefined;

      if (nested) actions.push(...nested);
      else if (
        !item.targetMacro &&
        segment &&
        (item.actionOn === true || item.actionOn === false)
      )
        actions.push(action(segment, item.actionOn));
      else {
        valid = false;
        break;
      }
    }

    if (valid) add(command.phrase, actions);
  }

  return routes;
}
