import { afterEach, describe, expect, it, vi } from "vitest";
import {
  confirmEmployeeImport,
  downloadEmployeeImportResult,
  getEmployeeImportPreview,
  getEmployeeImportResult,
  previewEmployeeImport,
} from "./admin-api";

function jsonResponse(payload: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      "content-type": "application/json",
    },
    ...init,
  });
}

describe("employee import admin API helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("loads the stored preview payload for the mapped workbook batch", async () => {
    const previewPayload = {
      batchId: "IMPORT-20260730-MAPPED",
      previewToken: "preview-token",
      importMode: "CREATE_OR_UPDATE",
      process_valid_rows_only: true,
      totalRows: 119,
      validRows: 118,
      invalidRows: 1,
      duplicateRows: 0,
      rowsReadyForImport: 118,
      summary: {
        totalRows: 119,
        readyForImport: 118,
        invalidRecords: 1,
      },
      rows: [
        {
          rowNumber: 59,
          identifier: "Jayman Hiten Chohan",
          status: "INVALID_RECORD",
          issues: [
            {
              field: "employment_date",
              message: "Employment date cannot be in the future",
            },
          ],
        },
        {
          rowNumber: 68,
          identifier: "KVA Krishnan",
          status: "READY_FOR_IMPORT",
          warnings: [
            "Device employee number is blank. HRMS will use the employee number for access-device assignment during import.",
          ],
          device_assignment_status: "DEVICE_ASSIGNMENT_WARNING",
          device_assignment_message:
            "Device employee number is blank. HRMS will use the employee number for access-device assignment during import.",
          device_codes: ["DEVICE-DSM-01"],
          provided_device_employee_number: "",
          effective_device_employee_number: "AICL-00068",
        },
      ],
    };

    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(previewPayload));
    vi.stubGlobal("fetch", fetchMock);

    const result = await getEmployeeImportPreview(
      "token",
      "IMPORT-20260730-MAPPED",
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8888/api/employees/import/IMPORT-20260730-MAPPED/preview",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
          Authorization: "Bearer token",
        }),
      }),
    );
    expect(result).toEqual(previewPayload);
  });

  it("returns a JSON import result summary for the mapped workbook batch", async () => {
    const resultPayload = {
      batchId: "IMPORT-20260730-MAPPED",
      status: "COMPLETED_WITH_ERRORS",
      summary: {
        totalUploaded: 119,
        selectedForImport: 117,
        successfullyImported: 117,
        invalidSkipped: 2,
      },
      rows: [
        {
          rowNumber: 59,
          status: "INVALID_RECORD",
        },
      ],
    };

    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(resultPayload));
    vi.stubGlobal("fetch", fetchMock);

    const result = await getEmployeeImportResult(
      "token",
      "IMPORT-20260730-MAPPED",
    );

    expect(result).toEqual({
      type: "json",
      payload: resultPayload,
    });
  });

  it("sends the activation and employee number modes with the preview file", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ batchId: "IMPORT-1", rows: [] }));
    vi.stubGlobal("fetch", fetchMock);

    await previewEmployeeImport(
      "token",
      {
        import_mode: "CREATE_ONLY",
        process_valid_rows_only: true,
        activation_mode: "MIGRATE_AS_ACTIVE",
        employee_number_mode: "PRESERVE_SOURCE",
      },
      new Blob(["First Name"]),
      "employees.xlsx",
    );

    const body = fetchMock.mock.calls[0][1].body as FormData;
    expect(body.get("import_mode")).toBe("CREATE_ONLY");
    expect(body.get("activation_mode")).toBe("MIGRATE_AS_ACTIVE");
    expect(body.get("employee_number_mode")).toBe("PRESERVE_SOURCE");
  });

  it("leaves the modes out when they are not chosen", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ batchId: "IMPORT-1", rows: [] }));
    vi.stubGlobal("fetch", fetchMock);

    await previewEmployeeImport(
      "token",
      { import_mode: "CREATE_ONLY" },
      new Blob(["First Name"]),
      "employees.xlsx",
    );

    const body = fetchMock.mock.calls[0][1].body as FormData;
    expect(body.has("activation_mode")).toBe(false);
    expect(body.has("employee_number_mode")).toBe(false);
  });

  it("passes execution_mode when confirming an employee import", async () => {
    const confirmPayload = {
      batchId: "IMPORT-20260812-CONFIRM",
      status: "QUEUED",
    };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(confirmPayload));
    vi.stubGlobal("fetch", fetchMock);

    const result = await confirmEmployeeImport("token", {
      preview_token: "preview-token",
      process_valid_rows_only: true,
      execution_mode: "SYNC",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8888/api/employees/import/confirm",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          preview_token: "preview-token",
          process_valid_rows_only: true,
          execution_mode: "SYNC",
        }),
      }),
    );
    expect(result).toEqual(confirmPayload);
  });

  it("treats a result endpoint workbook response as a downloadable file", async () => {
    const workbookBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(workbookBytes, {
        status: 200,
        headers: {
          "content-type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "content-disposition":
            'attachment; filename="employee-import-result-IMPORT-20260730-MAPPED.xlsx"',
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await getEmployeeImportResult(
      "token",
      "IMPORT-20260730-MAPPED",
    );

    expect(result.type).toBe("file");
    if (result.type !== "file") {
      throw new Error("Expected a file response");
    }
    expect(result.filename).toBe(
      "employee-import-result-IMPORT-20260730-MAPPED.xlsx",
    );
    expect(result.blob.size).toBe(workbookBytes.byteLength);
  });

  it("downloads the dedicated Excel error report route", async () => {
    const workbookBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(workbookBytes, {
        status: 200,
        headers: {
          "content-type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "content-disposition":
            'attachment; filename="IMPORT-20260730-MAPPED-result.xlsx"',
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await downloadEmployeeImportResult(
      "token",
      "IMPORT-20260730-MAPPED",
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8888/api/employees/import/IMPORT-20260730-MAPPED/errors/download",
      expect.objectContaining({
        method: "GET",
      }),
    );
    expect(result.filename).toBe("IMPORT-20260730-MAPPED-result.xlsx");
    expect(result.blob.size).toBe(workbookBytes.byteLength);
  });
});
