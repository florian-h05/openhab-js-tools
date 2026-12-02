/**
 * Creates an alarm clock configurable over Items, therefore compatible with Sitemaps.
 *
 * Provides the Items of the alarm clock, if they do not exist yet, and adds them to the group Item:
 * - a Switch named `<base>_Enabled` to enable or disable the alarm,
 * - a Switch for each weekday, named `<base>_MON` to `<base>_SUN`,
 * - a DateTime Item named `<base>_Time` for the alarm time.
 *
 * `<base` is derived from the group name and removes the leading `g` (if any).
 * **Note:** The provided Items are bound to the lifecycle of script creating them. If the script is removed, the Items are removed as well.
 *
 * The states of these Items are restored from the persistence service on creation and persisted on every change.
 *
 * @example
 * rulesx.createAlarmClock('gAlarm1', data => { console.log('Alarm 1 fired.'); }, 'mapdb');
 *
 * @memberof rulesx
 * @param {string} groupItemName name of the group Item that contains the alarm clock Items
 * @param {function} alarmFunc function to execute when the alarm clock fires
 * @param {string} persistenceServiceId ID of the persistence service used to persist and restore the Item states
 * @param {string} [switchLabel='Aktiviert'] label of the switch Item that enables or disables the alarm
 * @param {string[]} [weekdaysLabels=['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']] labels of the weekday Items, starting with Monday
 * @param {string} [timeLabel='Zeit'] label of the DateTime Item that contains the alarm time
 */
export function createAlarmClock(groupItemName: string, alarmFunc: Function, persistenceServiceId: string, switchLabel?: string, weekdaysLabels?: string[], timeLabel?: string): void;
//# sourceMappingURL=alarmClock.d.ts.map