# Factory Empire Firestore Security Specification

## 1. Data Invariants
1. **Identity Isolation**: A `users/{userId}` document may only be read, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId`. No user may list other users' profiles.
2. **Master Gate Save Ownership**: Every `users/{userId}/saves/{slotId}` document requires its parent `users/{userId}` profile document to exist (`exists(...)`), and `ownerId` must equal both `userId` and `request.auth.uid`.
3. **Payload Subcollection Integrity**: Every chunk in `users/{userId}/saves/{slotId}/payload/{partId}` requires its parent save document `users/{userId}/saves/{slotId}` to exist (`exists(...)`), `ownerId == userId == request.auth.uid`, `slotId == slotId`, `partId in ['core', 'buildings', 'trains', 'deltas']`, and `updatedAt == request.time`.
4. **Immutability**: `uid` and `createdAt` on `UserProfile`, and `ownerId` and `createdAt` on `UserSaveMeta`, are immutable after creation.
5. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
6. **Strict Schema & Bounds**: All string lengths (`displayName <= 80`, `name <= 80`, `seed <= 64`, IDs `<= 128` matching `^[a-zA-Z0-9_\-]+$`), enums (`authProvider`, `mode`, `mapSize`, `partId`), and numeric bounds (`era` in `1..7`, `simTimeSec >= 0`, `population >= 0`) are enforced on every write.

## 2. "Dirty Dozen" + Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Profile Create**: `create /users/user1` with `auth == null`.
2. **Unverified Email Write**: `create /users/user1` with `auth.uid == 'user1'` and `auth.token.email_verified == false`.
3. **Cross-User Profile Hijack**: `create /users/user2` with `auth.uid == 'user1'` (`uid: 'user2'`).
4. **Profile UID Spoof**: `create /users/user1` with `auth.uid == 'user1'` and `data.uid == 'user2'`.
5. **Shadow Field Injection on Profile**: `create /users/user1` including `{ role: 'admin', isVerified: true }`.
6. **Oversized DisplayName DoS**: `create /users/user1` with `displayName` of 500 characters (`> 80`).
7. **Client Timestamp Forgery**: `create /users/user1` with `createdAt` set to a client-chosen timestamp `!= request.time`.
8. **Immutable Field Mutation**: `update /users/user1` attempting to alter `createdAt` or `uid`.
9. **Users Collection Scraping**: `list /users` by any signed-in user.
10. **Orphan Save Creation**: `create /users/user1/saves/slot1` when `/users/user1` does not exist.
11. **Malformed Document ID Injection**: `create /users/user1/saves/bad$id!` violating `^[a-zA-Z0-9_\-]+$`.
12. **Invalid Era / Enum Tampering**: `update /users/user1/saves/slot1` with `era: 99` or `mode: 'godmode'` or shadow field `cheat: true`.
13. **Cross-User Payload Write**: `create /users/user2/saves/slot1/payload/core` with `auth.uid == 'user1'`.
14. **Slot ID Mismatch**: `create /users/user1/saves/slot1/payload/core` with `slotId: 'slot2'`.
15. **Invalid Payload Part Enum**: `create /users/user1/saves/slot1/payload/exploit` with `partId: 'exploit'`.
16. **Orphan Payload Part**: `create /users/user1/saves/ghostSlot/payload/core` when `/users/user1/saves/ghostSlot` does not exist.
