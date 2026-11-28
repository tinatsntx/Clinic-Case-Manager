import { afterEach, expect, it, vi } from "vitest";
import { ApiError, createApiClient, deviceWriteConflict } from "../api/client";
import type { PatientEnvelope, TaskItemEnvelope } from "../types";

afterEach(() => vi.unstubAllGlobals());

it.each(["record_deleted", "not_found", undefined])("handles a device write 404 with error %s", async (error) => {
  const baseUrl = "https://synthetic.example";
  const client = createApiClient({ baseUrl, getSession: () => null, devAuthEnabled: false, authMode: "token" });
  const fetch = vi.fn(async () => Response.json(error ? { error } : {}, { status: 404 }));
  vi.stubGlobal("fetch", fetch);
  const id = "00000000-0000-4000-8000-000000000123";
  const writes = [
    () => client.updatePatient(id, {} as PatientEnvelope),
    () => client.deletePatient(id),
    () => client.updateTaskItem(id, {} as TaskItemEnvelope),
    () => client.deleteTaskItem(id)
  ];

  for (const write of writes) {
    const result = write();
    if (error === "record_deleted") {
      await expect(result).rejects.toBeInstanceOf(ApiError);
      expect(deviceWriteConflict(await result.catch((failure: unknown) => failure)))
        .toEqual({ deleted: true, currentVersion: null });
    } else {
      await expect(result).resolves.toBeNull();
    }
  }
  expect(fetch.mock.calls).toHaveLength(4);
});
