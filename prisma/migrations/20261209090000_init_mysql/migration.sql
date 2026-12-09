-- CreateTable
CREATE TABLE `BusinessSettings` (
    `id` VARCHAR(191) NOT NULL DEFAULT 'default',
    `displayName` VARCHAR(191) NOT NULL,
    `displayNameAr` VARCHAR(191) NOT NULL,
    `taglineEn` TEXT NOT NULL,
    `taglineAr` TEXT NOT NULL,
    `studioAreaEn` VARCHAR(191) NOT NULL,
    `studioAreaAr` VARCHAR(191) NOT NULL,
    `studioAddressEn` TEXT NOT NULL,
    `studioAddressAr` TEXT NOT NULL,
    `timezone` VARCHAR(191) NOT NULL DEFAULT 'Africa/Cairo',
    `currency` VARCHAR(191) NOT NULL DEFAULT 'EGP',
    `defaultLanguage` VARCHAR(191) NOT NULL DEFAULT 'en',
    `slotIntervalMin` INTEGER NOT NULL DEFAULT 30,
    `minNoticeHours` INTEGER NOT NULL DEFAULT 24,
    `bookingHorizonDays` INTEGER NOT NULL DEFAULT 90,
    `partyChangeoverMin` INTEGER NOT NULL DEFAULT 10,
    `partyFinalBufferMin` INTEGER NOT NULL DEFAULT 15,
    `maxPartySize` INTEGER NOT NULL DEFAULT 6,
    `depositPercent` INTEGER NOT NULL DEFAULT 25,
    `depositPolicyEn` TEXT NOT NULL,
    `depositPolicyAr` TEXT NOT NULL,
    `cancellationPolicyEn` TEXT NOT NULL,
    `cancellationPolicyAr` TEXT NOT NULL,
    `balancePolicyEn` TEXT NOT NULL,
    `balancePolicyAr` TEXT NOT NULL,
    `nextBookingNumber` INTEGER NOT NULL DEFAULT 1001,
    `demoBaseline` VARCHAR(191) NOT NULL,
    `isDemo` BOOLEAN NOT NULL DEFAULT true,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `WorkingHours` (
    `weekday` INTEGER NOT NULL,
    `isOpen` BOOLEAN NOT NULL,
    `openMin` INTEGER NOT NULL,
    `closeMin` INTEGER NOT NULL,

    PRIMARY KEY (`weekday`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Service` (
    `id` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `category` ENUM('BRIDAL', 'ENGAGEMENT', 'SOIREE', 'TRIAL', 'LESSON', 'GUEST', 'EDITORIAL') NOT NULL,
    `nameEn` VARCHAR(191) NOT NULL,
    `nameAr` VARCHAR(191) NOT NULL,
    `descriptionEn` TEXT NOT NULL,
    `descriptionAr` TEXT NOT NULL,
    `durationMin` INTEGER NOT NULL,
    `prepMin` INTEGER NOT NULL,
    `cleanupMin` INTEGER NOT NULL,
    `priceMinor` INTEGER NOT NULL,
    `priceType` ENUM('FIXED', 'FROM', 'QUOTE') NOT NULL DEFAULT 'FIXED',
    `guestPriceMinor` INTEGER NULL,
    `guestDurationMin` INTEGER NULL,
    `allowsStudio` BOOLEAN NOT NULL DEFAULT true,
    `allowsMobile` BOOLEAN NOT NULL DEFAULT true,
    `supportsParty` BOOLEAN NOT NULL DEFAULT false,
    `requiresReadyBy` BOOLEAN NOT NULL DEFAULT false,
    `isPublic` BOOLEAN NOT NULL DEFAULT true,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `Service_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TravelZone` (
    `id` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `nameEn` VARCHAR(191) NOT NULL,
    `nameAr` VARCHAR(191) NOT NULL,
    `travelMin` INTEGER NOT NULL,
    `feeMinor` INTEGER NOT NULL,
    `requiresQuote` BOOLEAN NOT NULL DEFAULT false,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `TravelZone_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Resource` (
    `id` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `nameAr` VARCHAR(191) NOT NULL,
    `kind` ENUM('ARTIST', 'ASSISTANT') NOT NULL,
    `isLead` BOOLEAN NOT NULL DEFAULT false,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `colorToken` VARCHAR(191) NOT NULL DEFAULT 'plum',
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `scheduleRev` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `Resource_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AvailabilityBlock` (
    `id` VARCHAR(191) NOT NULL,
    `resourceId` VARCHAR(191) NULL,
    `startsAt` DATETIME(3) NOT NULL,
    `endsAt` DATETIME(3) NOT NULL,
    `kind` ENUM('TIME_OFF', 'PERSONAL') NOT NULL DEFAULT 'PERSONAL',
    `reason` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AvailabilityBlock_startsAt_idx`(`startsAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Client` (
    `id` VARCHAR(191) NOT NULL,
    `fullName` VARCHAR(191) NOT NULL,
    `phone` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NULL,
    `preferredLanguage` VARCHAR(191) NOT NULL DEFAULT 'ar',
    `source` VARCHAR(191) NULL,
    `skinType` VARCHAR(191) NULL,
    `skinNotes` TEXT NULL,
    `preferences` TEXT NULL,
    `privateNotes` TEXT NULL,
    `isDemo` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Client_phone_idx`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Look` (
    `id` VARCHAR(191) NOT NULL,
    `clientId` VARCHAR(191) NOT NULL,
    `bookingId` VARCHAR(191) NULL,
    `title` VARCHAR(191) NOT NULL,
    `occasion` VARCHAR(191) NULL,
    `lookDate` DATETIME(3) NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `isTrial` BOOLEAN NOT NULL DEFAULT false,
    `approved` BOOLEAN NOT NULL DEFAULT false,
    `finish` VARCHAR(191) NULL,
    `coverage` VARCHAR(191) NULL,
    `skinPrep` TEXT NULL,
    `lipShade` TEXT NULL,
    `trialFeedback` TEXT NULL,
    `adjustments` TEXT NULL,
    `privateNotes` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Look_clientId_lookDate_idx`(`clientId`, `lookDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `LookProduct` (
    `id` VARCHAR(191) NOT NULL,
    `lookId` VARCHAR(191) NOT NULL,
    `area` VARCHAR(191) NOT NULL,
    `product` VARCHAR(191) NOT NULL,
    `shade` VARCHAR(191) NULL,
    `note` TEXT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Booking` (
    `id` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(191) NOT NULL,
    `publicToken` VARCHAR(191) NOT NULL,
    `status` ENUM('PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `clientId` VARCHAR(191) NOT NULL,
    `serviceId` VARCHAR(191) NOT NULL,
    `resourceId` VARCHAR(191) NOT NULL,
    `startsAt` DATETIME(3) NOT NULL,
    `endsAt` DATETIME(3) NOT NULL,
    `blockStartsAt` DATETIME(3) NOT NULL,
    `blockEndsAt` DATETIME(3) NOT NULL,
    `prepMin` INTEGER NOT NULL,
    `cleanupMin` INTEGER NOT NULL,
    `travelMin` INTEGER NOT NULL,
    `serviceMin` INTEGER NOT NULL,
    `locationType` ENUM('STUDIO', 'MOBILE') NOT NULL,
    `travelZoneId` VARCHAR(191) NULL,
    `address` TEXT NULL,
    `readyBy` DATETIME(3) NULL,
    `partySize` INTEGER NOT NULL DEFAULT 1,
    `notes` TEXT NULL,
    `internalNotes` TEXT NULL,
    `source` ENUM('PUBLIC_FORM', 'WHATSAPP', 'INSTAGRAM', 'PHONE', 'REFERRAL', 'WALK_IN') NOT NULL DEFAULT 'PUBLIC_FORM',
    `servicePriceMinor` INTEGER NOT NULL,
    `guestsPriceMinor` INTEGER NOT NULL DEFAULT 0,
    `travelFeeMinor` INTEGER NOT NULL DEFAULT 0,
    `quotedTotalMinor` INTEGER NOT NULL,
    `agreedPriceMinor` INTEGER NULL,
    `depositRequiredMinor` INTEGER NOT NULL,
    `priceNeedsQuote` BOOLEAN NOT NULL DEFAULT false,
    `confirmedAt` DATETIME(3) NULL,
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `cancelledAt` DATETIME(3) NULL,
    `cancelReason` TEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Booking_reference_key`(`reference`),
    UNIQUE INDEX `Booking_publicToken_key`(`publicToken`),
    INDEX `Booking_status_blockStartsAt_idx`(`status`, `blockStartsAt`),
    INDEX `Booking_resourceId_blockStartsAt_idx`(`resourceId`, `blockStartsAt`),
    INDEX `Booking_clientId_idx`(`clientId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BookingEvent` (
    `id` VARCHAR(191) NOT NULL,
    `bookingId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(191) NOT NULL,
    `fromStatus` VARCHAR(191) NULL,
    `toStatus` VARCHAR(191) NULL,
    `message` TEXT NOT NULL,
    `dataJson` TEXT NULL,
    `actor` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `BookingEvent_bookingId_createdAt_idx`(`bookingId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Payment` (
    `id` VARCHAR(191) NOT NULL,
    `bookingId` VARCHAR(191) NOT NULL,
    `kind` ENUM('DEPOSIT', 'PAYMENT', 'REFUND') NOT NULL,
    `amountMinor` INTEGER NOT NULL,
    `method` ENUM('CASH', 'INSTAPAY', 'BANK_TRANSFER', 'WALLET', 'CARD') NOT NULL,
    `reference` VARCHAR(191) NULL,
    `note` TEXT NULL,
    `receivedAt` DATETIME(3) NOT NULL,
    `refundOfId` VARCHAR(191) NULL,
    `createdBy` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Payment_bookingId_idx`(`bookingId`),
    INDEX `Payment_receivedAt_idx`(`receivedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Expense` (
    `id` VARCHAR(191) NOT NULL,
    `bookingId` VARCHAR(191) NOT NULL,
    `category` ENUM('ASSISTANT', 'TRAVEL', 'PRODUCTS', 'LASHES', 'EQUIPMENT', 'OTHER') NOT NULL,
    `amountMinor` INTEGER NOT NULL,
    `description` TEXT NOT NULL,
    `incurredAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Expense_bookingId_idx`(`bookingId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `BridalEvent` (
    `id` VARCHAR(191) NOT NULL,
    `bookingId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `venue` TEXT NOT NULL,
    `readyBy` DATETIME(3) NOT NULL,
    `changeoverMin` INTEGER NOT NULL DEFAULT 10,
    `finalBufferMin` INTEGER NOT NULL DEFAULT 15,
    `notes` TEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `BridalEvent_bookingId_key`(`bookingId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Participant` (
    `id` VARCHAR(191) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `role` ENUM('BRIDE', 'MOTHER_OF_BRIDE', 'BRIDESMAID', 'OTHER') NOT NULL,
    `serviceId` VARCHAR(191) NOT NULL,
    `durationMin` INTEGER NOT NULL,
    `resourceId` VARCHAR(191) NOT NULL,
    `startsAt` DATETIME(3) NOT NULL,
    `prepStatus` ENUM('NOT_STARTED', 'IN_PROGRESS', 'READY') NOT NULL DEFAULT 'NOT_STARTED',
    `notes` TEXT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SampleInquiry` (
    `id` VARCHAR(191) NOT NULL,
    `label` VARCHAR(191) NOT NULL,
    `text` TEXT NOT NULL,
    `language` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CommunicationDraft` (
    `id` VARCHAR(191) NOT NULL,
    `inquiry` TEXT NOT NULL,
    `language` VARCHAR(191) NOT NULL,
    `provider` VARCHAR(191) NOT NULL,
    `intentsJson` TEXT NOT NULL,
    `sourcesJson` TEXT NOT NULL,
    `generatedText` TEXT NOT NULL,
    `finalText` TEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'GENERATED',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `User` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `role` VARCHAR(191) NOT NULL,
    `passcodeHash` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Session` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `AvailabilityBlock` ADD CONSTRAINT `AvailabilityBlock_resourceId_fkey` FOREIGN KEY (`resourceId`) REFERENCES `Resource`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Look` ADD CONSTRAINT `Look_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Look` ADD CONSTRAINT `Look_bookingId_fkey` FOREIGN KEY (`bookingId`) REFERENCES `Booking`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `LookProduct` ADD CONSTRAINT `LookProduct_lookId_fkey` FOREIGN KEY (`lookId`) REFERENCES `Look`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `Client`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_serviceId_fkey` FOREIGN KEY (`serviceId`) REFERENCES `Service`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_resourceId_fkey` FOREIGN KEY (`resourceId`) REFERENCES `Resource`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_travelZoneId_fkey` FOREIGN KEY (`travelZoneId`) REFERENCES `TravelZone`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BookingEvent` ADD CONSTRAINT `BookingEvent_bookingId_fkey` FOREIGN KEY (`bookingId`) REFERENCES `Booking`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Payment` ADD CONSTRAINT `Payment_bookingId_fkey` FOREIGN KEY (`bookingId`) REFERENCES `Booking`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Payment` ADD CONSTRAINT `Payment_refundOfId_fkey` FOREIGN KEY (`refundOfId`) REFERENCES `Payment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_bookingId_fkey` FOREIGN KEY (`bookingId`) REFERENCES `Booking`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BridalEvent` ADD CONSTRAINT `BridalEvent_bookingId_fkey` FOREIGN KEY (`bookingId`) REFERENCES `Booking`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Participant` ADD CONSTRAINT `Participant_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `BridalEvent`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Participant` ADD CONSTRAINT `Participant_serviceId_fkey` FOREIGN KEY (`serviceId`) REFERENCES `Service`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Participant` ADD CONSTRAINT `Participant_resourceId_fkey` FOREIGN KEY (`resourceId`) REFERENCES `Resource`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Session` ADD CONSTRAINT `Session_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- ───────────── Hand-written constraints (not expressible in Prisma) ─────────────
-- MySQL / MariaDB have no exclusion constraints. Two CONFIRMED / IN_PROGRESS
-- bookings for the same resource must never overlap; that is enforced by the
-- application: every write that creates or moves occupied time locks the
-- resource row (SELECT … FOR UPDATE) and re-checks overlaps in the same
-- READ COMMITTED transaction (src/server/domain/bookings.ts, bridal-service.ts).
-- Both MariaDB (10.2+) and MySQL (8.0.16+) enforce CHECK constraints.

ALTER TABLE `Booking`
  ADD CONSTRAINT `Booking_block_contains_service`
  CHECK (`blockStartsAt` <= `startsAt` AND `startsAt` < `endsAt` AND `endsAt` <= `blockEndsAt`);

ALTER TABLE `Payment` ADD CONSTRAINT `Payment_amount_positive` CHECK (`amountMinor` > 0);
ALTER TABLE `Expense` ADD CONSTRAINT `Expense_amount_positive` CHECK (`amountMinor` > 0);
ALTER TABLE `Booking` ADD CONSTRAINT `Booking_amounts_non_negative`
  CHECK (`quotedTotalMinor` >= 0 AND (`agreedPriceMinor` IS NULL OR `agreedPriceMinor` >= 0) AND `depositRequiredMinor` >= 0);
