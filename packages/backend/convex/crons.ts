/**
 * Scheduled housekeeping. Each job is an internal function that does a bounded
 * amount of work and is safe to run again.
 */
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Uploads nobody registered, and files that were never attached to anything.
crons.daily("remove orphaned uploads", { hourUTC: 3, minuteUTC: 10 }, internal.storage.removeOrphans, {});

// Sign-ups that were started and never finished, expired discount claims,
// captured development e-mail, the delivery component's copies of sent mail, and
// expired sessions of dormant accounts.
crons.daily("remove stale sign-in leftovers", { hourUTC: 3, minuteUTC: 25 }, internal.maintenance.sweep, {});

export default crons;
