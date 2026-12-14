# SPEC 59 — Settings sections and account deletion

> **Status:** Implemented
> **Depends on:** SPEC 10, SPEC 11, SPEC 42, SPEC 44, SPEC 50, SPEC 55
> **Date:** 2026-12-12
> **Objective:** Complete S13 with Profile, Account, Preferences and Delete account, and add "Edit profile" to the own profile (ROADMAP M12.2).

## Scope

**In:**

- `/settings/profile`: photo (upload, crop, change, remove), display name, username with live availability, bio (300, counter). `/settings` redirects here.
- `/settings/account`: email change, password change, set-password link for accounts without a password, link and unlink Google.
- `/settings/preferences`: rating style, progress style, language, theme, time zone. Each saves at once.
- `/settings/delete`: explanation and confirmation by typing the username.
- `DELETE /v1/me`.
- Better Auth `user.changeEmail` with confirmation to the current address, then verification of the new one. Two email templates (en, es).
- The stored `locale` and `theme` are applied on every signed-in device (ARCHITECTURE §11: locale comes from the user setting).
- "Edit profile" button on the own profile, linking to `/settings/profile`.
- Settings navigation order: Profile, Account, Preferences, Privacy, Tags, Yearly goal, Data, Delete account.

**Out of scope:**

- Reminder settings (P6, F1.5).
- Session list, two-factor, other social providers.
- A grace period or restore for deleted accounts.
- A confirmation email after deletion.
- Theme or language buttons outside `/settings/preferences`.

## Data model

No schema change and no migration.

`packages/shared`:

```ts
// me.ts
export const deleteAccountSchema = z.strictObject({ username: z.string().min(1).max(255) });
```

Behaviour of `DELETE /v1/me`:

- 204 on success. 401 without a session. 400 `VALIDATION_ERROR` for a bad body. 400 `USERNAME_MISMATCH` when `username` differs from the caller's username (case ignored). Counts against `writes`.
- Order: read the caller's private manual works; delete the `User` row (cascades every owned row); delete those works when no `UserBook` references them, with authors and series left without works; delete storage objects.
- Public and admin-approved works stay. Their `createdById` becomes null.
- Storage: delete everything under `avatars/{userId}/`. Delete objects under `covers/{userId}/` that no remaining `Edition.coverUrl` references. Storage failures are logged and never fail the request.
- Catalog rows are reached only through an exported `CatalogService` method. No new §7 exception.

## Screen behaviour

**Profile.** One form for name, username and bio with "Save changes"; toast "Profile updated". Username errors show under the field (`USERNAME_TAKEN`, `USERNAME_INVALID`). The photo saves on its own ("Save photo", "Remove photo"), with the crop and errors of onboarding step 2. A hint says that changing the username changes the profile link.

**Account.**

- Email: current address, "New email" field, "Change email". Success text: "Check {current email} to approve the change." The same text shows when the new address belongs to another account. Both links land on `/settings/account?emailLink=1`, which shows: "Link confirmed. Your email is {email}. If it has not changed yet, open the link sent to your new address."
- Password (account has one): current, new, confirm; "Change password"; toast "Password changed". Other sessions end. Wrong current password shows under its field.
- Password (no password): one line and "Email me a link", which uses the existing reset-password request. Toast "Check your inbox".
- Google: "Linked" with "Unlink", or "Link Google". Unlink is disabled with a hint when Google is the only sign-in method. A session older than Better Auth's fresh age shows "Sign in again to do this." Linking a Google account with another email shows an error.

**Preferences.** Choice groups for rating style (with star precision), progress style, language (English, Español) and theme (System, Light, Dark); a native select for time zone. Each change saves at once with toast "Preferences updated"; a failure restores the old value and shows an error toast. Language and theme apply without reload of the session.

**Delete account.** Text lists what is removed (library, sessions, highlights, reviews, followers, private manual books) and that it cannot be undone; suggests export with a link to `/settings/data`. Input "Type {username} to confirm"; the button stays disabled until it matches. On success the client signs out, clears the query cache and opens `/`.

**Stored language and theme.** After `GET /v1/me` of an onboarded user, the web sets the locale cookie and the next-themes theme when they differ from the stored values.

## Implementation plan

1. Shared schema and `DELETE /v1/me`: catalog method, service, controller, storage cleanup. Unit test for the object selection; integration tests (401, mismatch, cascade, public work kept, private work removed, another user untouched). The import job exits cleanly when its job row is gone, with a test.
2. Better Auth `changeEmail` and the two templates, with unit tests and an integration test for the two-link flow.
3. Changing `timeZone` emits `library.changed` so cached stats refresh, with a test.
4. Web: settings navigation, i18n keys and `/settings/profile`, sharing the photo editor with onboarding.
5. Web: "Edit profile" on the own profile.
6. Web: `/settings/preferences` and the stored locale and theme sync.
7. Web: `/settings/account`.
8. Web: `/settings/delete`.
9. Docs: DESIGN S13 and S11 "as built", ARCHITECTURE §7 and §8, ROADMAP checkbox.
10. e2e: `apps/e2e/tests/settings-profile.spec.ts`, `settings-account.spec.ts`, `settings-preferences.spec.ts`, `delete-account.spec.ts`, `settings.mobile.spec.ts`, axe scans in `a11y.spec.ts`. Existing Spanish specs store `es` through `support/users.ts`.

## Acceptance criteria

- [x] `/settings` opens Profile; the navigation lists the eight sections in order.
- [x] A saved name, username and bio show on the profile page after reload.
- [x] A taken username shows an error and changes nothing.
- [x] A photo can be uploaded, cropped and removed.
- [x] "Edit profile" shows on the own profile only, not for another reader or a visitor.
- [x] Email changes only after both links are opened.
- [x] After a password change the new password signs in, the old one does not, and other sessions end.
- [x] An account without a password is offered the set-password link.
- [x] Google cannot be unlinked when it is the only sign-in method.
- [x] Language and theme changes apply at once, survive reload and apply in a second browser after sign-in.
- [x] `DELETE /v1/me` with a wrong username deletes nothing.
- [x] After deletion the profile answers 404, sign-in fails, private manual works are gone and approved works remain.
- [x] A visitor on any `/settings/*` route is sent to sign-in.
- [x] All new copy exists in English and Spanish.
- [x] The e2e files of step 10 and the full e2e suite pass.

### UI states: Profile, Account, Preferences, Delete account

- [x] **Normal:** every field filled with stored values.
- [x] **Loading:** skeletons shaped like the form.
- [x] **Empty:** N/A, a settings form always has values.
- [x] **Error:** message and Retry when `GET /v1/me` or the account list fails; failed saves keep the draft.
- [x] **Light theme:** tokens only.
- [x] **Dark theme:** tokens only.
- [x] **Mobile:** top tabs scroll sideways, the page does not.
- [x] **Desktop:** left sub-navigation.

## Decisions

- **Yes:** one spec and one PR (user).
- **Yes:** email change approved from the current address first (user). A stolen session cannot take the account.
- **Yes:** accounts without a password get the reset-password link (user). No new endpoint.
- **Yes:** private manual works are deleted with the account (user). Nobody else can see them.
- **Yes:** language and theme live in Preferences only (user).
- **Yes:** the stored language wins over `Accept-Language` for signed-in users (ARCHITECTURE §11).
- **Yes:** a password change revokes other sessions, as a reset does (SPEC 10).
- **No:** `allowDifferentEmails` for Google linking. It widens account takeover risk.
- **No:** a new dependency for the time zone picker.
- **No:** a transaction across modules for deletion. A failure after the user row is gone leaves only invisible orphan rows.

## Risks

| Risk | Mitigation |
| --- | --- |
| Stored `en` overrides a browser in Spanish for an old account | Onboarding step 1 stored the UI language; Preferences changes it |
| Deleting a cover still used by a public work | Only objects no remaining edition references are deleted |
| Google linking cannot run in tests | Unit tests with a mocked client; hand test |

## What is **not** in this spec

- Reminders, session list, two-factor, account restore, deletion email.
