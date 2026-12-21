"use client";
import { useEffect, useState } from "react";
import { useMonitorNavigation } from "@/hooks/useMonitorNavigation";
import { Dialog } from "radix-ui";
import { Search, Server, ArrowRight, X } from "lucide-react";
import {
  Command,
  CommandInput,
  CommandList,
  CommandGroup,
  CommandItem,
  CommandEmpty,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { useMachines } from "./machines/MachineProvider";
import { machineKeywords, machineName } from "./machines/model";

const sections: Record<string, string> = {
  CPU: "ซีพียู processor",
  Memory: "แรม หน่วยความจำ ram",
  Disks: "ดิสก์ พื้นที่เก็บข้อมูล storage",
  Network: "เครือข่าย เน็ตเวิร์ก",
  Ports: "พอร์ต",
  Containers: "คอนเทนเนอร์ docker",
  Processes: "โปรเซส",
  Services: "บริการ",
};
type Action = [string, string, string | (() => void)];
export function CommandPalette({
  id,
  tv = false,
  onOpenChange,
  fullscreen,
}: {
  id: string;
  tv?: boolean;
  onOpenChange?: (value: boolean) => void;
  fullscreen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const navigate = useMonitorNavigation();
  const { machines: data, error } = useMachines();
  const current = data?.find((n) => n.ID === id);
  const base = "/dashboard?node=" + encodeURIComponent(id);
  function toggle(value: boolean) {
    setOpen(value);
    onOpenChange?.(value);
    setMessage("");
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.repeat ||
        event.isComposing ||
        !(event.code === "KeyK" || event.key.toLowerCase() === "k")
      )
        return;
      if (
        !open &&
        (document.querySelector('[role="dialog"],[role="listbox"]') ||
          (event.target instanceof HTMLElement &&
            event.target.closest(
              "input,textarea,select,[contenteditable=true]",
            )))
      )
        return;
      event.preventDefault();
      setOpen(!open);
      onOpenChange?.(!open);
      setMessage("");
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [open, onOpenChange]);
  function go(target: string | (() => void)) {
    toggle(false);
    if (typeof target === "function") {
      target();
      return;
    }
    if (
      target.endsWith("&edit=1") &&
      document.querySelector("[data-panel]") &&
      !tv &&
      location.pathname === "/dashboard"
    ) {
      window.history.replaceState(null, "", target);
      window.dispatchEvent(new Event("monitor:edit-layout"));
    } else navigate(target);
  }
  const nav: Action[] = [
    ["Dashboard", "หน้าหลัก live", base],
    ["Details", "รายละเอียด summary", base + "&tab=Summary"],
    ["History", "ประวัติ ย้อนหลัง", base + "&tab=History"],
    ["All machines", "ทุกเครื่อง fleet", "/dashboard?view=all"],
    ["Alerts", "แจ้งเตือน", "/dashboard?view=all&tab=Alerts"],
  ];
  const monitor: Action[] = (current?.Sections ?? [])
    .filter((k) => Object.hasOwn(sections, k))
    .map((k) => [k, sections[k], base + "&tab=" + k]);
  const actions: Action[] = [];
  if (
    id === "local" ||
    (current && ["online", "running"].includes(current.Status))
  )
    actions.push([
      "Edit layout",
      "ปรับแต่ง จัดหน้า dashboard preferences",
      base + "&edit=1",
    ]);
  actions.push(
    tv
      ? ["Exit TV mode", "ออกทีวี", base]
      : ["TV mode", "จอทีวี โทรทัศน์", base + "&tv=1"],
  );
  if (open && (document.fullscreenEnabled || fullscreen))
    actions.push([
      document.fullscreenElement ? "Leave fullscreen" : "Fullscreen",
      "เต็มจอ",
      fullscreen ??
        (() => {
          const request = document.fullscreenElement
            ? document.exitFullscreen()
            : document.documentElement.requestFullscreen();
          request.catch(() => {
            toggle(true);
            setMessage("Fullscreen unavailable");
          });
        }),
    ]);
  const settings: Action[] = [
    ["Settings", "ตั้งค่า", "/settings"],
    [
      "Machine settings",
      "เครื่องเริ่มต้น default alias local",
      "/settings#machines",
    ],
    ["Health API", "ตรวจสอบสถานะ", "/settings#health-checks"],
    [
      "Power settings",
      "ไฟฟ้า กำลังไฟ ปลั๊ก tuya watts",
      "/settings#power-settings",
    ],
    ["Passkeys", "พาสคีย์ ลงชื่อเข้าใช้ passkey", "/settings#passkeys"],
    ["Notifications", "การแจ้งเตือน ntfy", "/settings#notifications-title"],
  ];
  function group(title: string, items: Action[]) {
    return (
      items.length > 0 && (
        <CommandGroup heading={title}>
          {items.map(([name, keywords, target]) => (
            <CommandItem
              key={name}
              value={name}
              keywords={keywords.split(" ")}
              onSelect={() => go(target)}
            >
              <ArrowRight />
              {name}
            </CommandItem>
          ))}
        </CommandGroup>
      )
    );
  }
  return (
    <Dialog.Root open={open} onOpenChange={toggle}>
      <Dialog.Trigger asChild>
        <Button
          variant="ghost"
          size={tv ? "icon" : "sm"}
          title="Search (⌘K / Ctrl+K)"
          aria-keyshortcuts="Meta+K Control+K"
          className={
            tv
              ? ""
              : "ml-auto text-muted-foreground max-lg:size-9 max-lg:p-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          }
        >
          <Search />
          <span className="sr-only">Command palette</span>
          {!tv && <kbd className="hidden text-xs lg:inline">⌘K</kbd>}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1010] bg-black/70" />
        <Dialog.Content className="fixed top-[10dvh] left-1/2 z-[1011] w-[min(92vw,34rem)] -translate-x-1/2 overflow-hidden rounded-xl border bg-popover shadow-xl">
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <Dialog.Description className="sr-only">
            Search machines and commands. Navigate with arrow keys and Enter.
          </Dialog.Description>
          <Command loop label="Search machines and commands">
            <CommandInput
              placeholder="Search machines, IP or commands…"
              className="pr-9 max-md:pr-11"
            />
            <Dialog.Close asChild>
              <Button
                className="absolute top-0 right-1 max-md:size-11"
                size="icon"
                variant="ghost"
                aria-label="Close search"
              >
                <X />
              </Button>
            </Dialog.Close>
            {(message || error) && (
              <p role="status" className="p-2 text-xs text-amber-400">
                {message || "Inventory unavailable"}
              </p>
            )}
            <CommandList className="max-h-[min(60dvh,26rem)]">
              <CommandEmpty>No results found.</CommandEmpty>
              {group("Navigation", nav)}
              {!!data?.length && (
                <CommandGroup heading="Machines">
                  {data.map((n) => (
                    <CommandItem
                      key={n.ID}
                      value={"machine " + n.ID}
                      keywords={["เครื่อง", ...machineKeywords(n)]}
                      onSelect={() =>
                        go("/dashboard?node=" + encodeURIComponent(n.ID))
                      }
                    >
                      <Server />
                      <span className="min-w-0 break-all">
                        {machineName(n)}
                        <span className="block text-xs text-muted-foreground">
                          {[n.ID, ...(n.LocalIPs ?? [])].join(" · ")}
                        </span>
                      </span>
                      <span className="ml-auto text-xs text-muted-foreground">
                        {n.Status}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {group("Monitoring · " + id, monitor)}
              {group("Display", actions)}
              {group("Settings", settings)}
            </CommandList>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
