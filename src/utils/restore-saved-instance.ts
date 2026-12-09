/** Register first so a failed restore stays visible and repairable by name. */
export async function restoreSavedInstance<T>(options: {
  instance: T;
  register: (instance: T) => void;
  shouldConnect: boolean;
  connect: (instance: T) => Promise<unknown>;
  failed: () => void;
}): Promise<void> {
  options.register(options.instance);
  if (!options.shouldConnect) return;
  try {
    await options.connect(options.instance);
  } catch {
    options.failed();
  }
}
