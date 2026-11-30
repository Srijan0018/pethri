import assert from "node:assert/strict";
import test from "node:test";
import { getActorPermissions } from "../src/lib/actor-permissions.ts";

const noPermissions = {
  publish: false,
  media: false,
  live: false,
  breaking: false,
  moderate_comments: false,
  events: false,
  tip_review: false,
  verify_source: false,
  edit_all: false,
};

test("admin receives Website Manager permissions from the database role", () => {
  assert.deepEqual(getActorPermissions("admin", false, noPermissions), {
    publish: true,
    media: true,
    live: true,
    breaking: true,
    moderate_comments: true,
    events: true,
    tip_review: true,
    verify_source: true,
    edit_all: true,
  });
});

test("suspension removes all staff permissions, including admin permissions", () => {
  assert.deepEqual(getActorPermissions("admin", true, noPermissions), noPermissions);
});

test("reporter roles retain only their explicitly granted permissions", () => {
  const reporterPermissions = { ...noPermissions, publish: true, events: true };
  assert.deepEqual(
    getActorPermissions("correspondent", false, reporterPermissions),
    reporterPermissions
  );
});

test("citizens cannot inherit stale newsroom permission grants", () => {
  const stalePermissions = {
    publish: true,
    media: true,
    live: true,
    breaking: true,
    moderate_comments: true,
    events: true,
    tip_review: true,
    verify_source: true,
    edit_all: true,
  };
  assert.deepEqual(
    getActorPermissions("citizen", false, stalePermissions),
    noPermissions
  );
});
