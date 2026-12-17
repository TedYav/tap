/** Only fixtures which exercise a cold launch opt in, on their own runner socket. */
export function tmuxLaunchConfig(socket: string, flag: "-L" | "-S" = "-S", executable = Bun.which("tmux")!): string {
  const argv = [executable, flag, socket, "start-server", ";", "set-option", "-s", "exit-empty", "off"];
  return `\n[tmux]\nlaunch_command = ${JSON.stringify(argv)}\n`;
}
