import { describe, expect, it } from "vitest";
import { compareGroupRemoval } from "./employee-access-management";

describe("group removal preview", () => {
  it("shows doors lost and names the other groups that retain access", () => {
    const reception = { id: 5, name: "Reception staff" };
    const shared = { id: 6, name: "Staff access" };
    const front = { door_no: 1, door_name: "Reception", template_no: "1", template_name: "Office hours", groups: [reception, shared] };
    const store = { door_no: 2, door_name: "Storage", template_no: "1", template_name: "Office hours", groups: [reception] };
    const hall = { door_no: 3, door_name: "Hall", template_no: "1", template_name: "Office hours", groups: [shared] };
    const remainingFront = { ...front, groups: [shared] };
    expect(compareGroupRemoval([front, store, hall], [remainingFront, hall], 5)).toEqual({ removed: [store], retained: [remainingFront] });
  });
});
