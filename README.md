# openHAB JS Automation Tools

This library provides some utilities for the openHAB JS Scripting Add-On.

Please note that it depends on the [openHAB JavaScript Library](https://github.com/openhab/openhab-js), which is included in the JS Scripting Add-On by default.
Therefore, it is only listed in the devDependencies of this package.

[![js-semistandard-style](https://img.shields.io/badge/code%20style-semistandard-brightgreen.svg)](https://github.com/standard/semistandard)
[![npm version](https://badge.fury.io/js/@hotzware%2Fopenhab-tools.svg)](https://badge.fury.io/js/@hotzware%2Fopenhab-tools)

## Installation

- Requires the openHAB [JavaScript binding](https://www.openhab.org/addons/automation/jsscripting/) which comes with a version of the [openHAB
library](https://www.npmjs.com/package/openhab).
- Go to the javascript user scripts directory: `cd $OPENHAB_CONF/automation/js`
- Run `npm install @hotzware/openhab-tools` (you may need to install npm)

## Compatibility

This library depends on `openhab` >= 5.12.0 (which is included since openHAB 5.1.0).

`openhab` is already included with the add-on.
Just make sure you have a compatible version installed (use `console.log(utils.OPENHAB_JS_VERSION)` to check the currently used version).

## Conventions

### Window States

Whilst contacts normally only have a binary state, `0` for `CLOSED` and `1` for `OPEN`, this is sometimes not enough.

Especially speaking about windows, most windows have more than a simple open or closed state.
Normal German windows have three states: Closed, tilted, opened.
I even have windows in the rooftop with four states: Closed, small ventilation (a bit opened), large ventilation (more opened), (fully) opened.

To work with these more complex states, the following convention is made:

- `0` represents `CLOSED`
- `0.3` represents small ventilation
- `0.5` represents tilted and large ventilation
- `1` represents `OPEN`

In general, any decimal in the range `(0, 1]` represents some form of open.
By still using 0 and 1 for closed and open, this format is compatible with the binary format, just round up the float using `Math.ceil()`.

If the closed state is required, this library will check for equality to 0.
If any opened state is required, it will check for greater than 0.

## API

To have a look at all capabilities of this library, have a look at the [JSDoc](https://florian-h05.github.io/openhab-js-tools/index.html).

The README will only take care of the most important stuff, and explain the more complicated ones.

### `itemutils`

#### `dimItem`

Dims an Item step-by-step to a target state.

```js
const { itemutils } = require('@hotzware/openhab-tools');
// Dim the Bedroom_Light to 50% in 750 seconds (1% each 15 seconds).
itemutils.dimItem('Bedroom_Light', 50.0, 1, 15 * 1000);
```

See [JSDoc: dimItem()](https://florian-h05.github.io/openhab-js-tools/itemutils.html#.dimItem) for full API documentation.

#### `createExpireCountdownRule`

Creates a rule that performs an action on an Item after a delay, unless the Item receives its target state or command in the meantime.
Every state update or command of the monitored Item restarts the timer, e.g. to automatically switch off a fan after 15 minutes of inactivity.

Optionally, a `Number:Time` Item can be provided to show the remaining countdown in seconds, updated every second.

```js
const { itemutils } = require('@hotzware/openhab-tools');
const { time } = require('openhab');
// Switch off the bathroom fan 15 minutes after its last command or state change.
itemutils.createExpireCountdownRule({
  itemName: 'Bathroom_Fan',
  delay: time.Duration.ofMinutes(15),
  action: 'COMMAND', // or 'STATE' to only update the state
  targetState: 'OFF',
  ignoreStateUpdates: false, // true: only commands reset the timer
  ignoreCommands: false, // true: only state updates reset the timer
  countdownItemName: 'Bathroom_Fan_Countdown' // optional Number:Time Item
});
```

If the Item receives the `targetState` (as a command or state update), the running timer is cancelled instead of restarted.

See [JSDoc: createExpireCountdownRule()](https://florian-h05.github.io/openhab-js-tools/itemutils.html#.createExpireCountdownRule) for full API documentation.

### `rulesx`

This namespace provides complete rules with specific functionality such as alarm clock and open window alerting.
It also provides the utilities it uses internally in its rules.
The rules from this namespace are developed to be created from file-based scripts only!

#### `createAlarmClock`

Create an alarm clock with time and days configurable over Items, therefore compatible with Sitemaps.

Pass a group Item as the base of the alarm clock. The alarm clock provides the Items it needs and adds them to the group:

| Item                                  | Type     | Purpose                                                       |
|---------------------------------------|----------|---------------------------------------------------------------|
| _base_`_Enabled`                      | Switch   | Enable/disable the alarm (default label: `Aktiviert`)        |
| _base_`_MON` ... _base_`_SUN`           | Switch   | Days the alarm is active on (default labels: German weekdays) |
| _base_`_Time`                         | DateTime | Alarm time, only the time of day is used (default label: `Zeit`) |

_base_ is the group name without a leading `g` followed by an uppercase letter, e.g. the group `gAlarm1` results in the Items `Alarm1_Enabled`, `Alarm1_MON`, ..., `Alarm1_Time`.
Items that already exist are reused.
**Note:** The lifecycle of provided Items is bound to the lifecycle of the script creating them, i.e. they are removed when the script is removed.

The states of these Items are restored from the persistence service when the alarm clock is created, e.g. after a restart, and persisted with it on every change.
Items that already have a state are not restored.

##### Alarm Rule

```javascript
const { rulesx } = require('@hotzware/openhab-tools');
rulesx.createAlarmClock('gAlarm1', data => { console.log('Alarm 1 fired.'); }, 'mapdb');
```

The optional parameters set the labels of the Items, in this order: the switch label, the weekday labels starting with Monday, and the time label.

```javascript
rulesx.createAlarmClock('gAlarm1', data => { console.log('Alarm 1 fired.'); }, 'mapdb', 'Alarm', ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], 'Weckzeit');
```

See [JSDoc: createAlarmClock()](https://florian-h05.github.io/openhab-js-tools/rulesx.html#.createAlarmClock) for full API documentation.

#### `createSceneEngine`

Call scene by sending a command to the `sceneItem`.

When a member of the scene changes it's state, the rule will check whether a 
defined scene is matching the current states and which scene.

It creates a full rule with triggers and actions out of your scene definition.

###### The `sceneItem`

Must be a Number item.
You can assign a scene to every positive integer value, except to 0.

0 is the value the Item is et to when no match with a scene is found on members' change.

###### Scene definition

Scene definition works with an array of objects.

```javascript
const sceneDefinition = {
  controller: 'scene call item name',
  scenes: [ // For each numeric state of the controller Item one object.
    { // Object for the value 1 of the controller Item.
      value: 1,
      targets: [ // Target states of items in the scene. Parameters explained later.
        { item: 'Florian_Licht', value: 'ON', required: true, conditionFn: function() { return parseFloat(items.getItem('Helligkeit').state) >= 10000; } },
        { item: 'Florian_LED_Stripes', value: 'OFF', required: false }
      ] 
    },
    { // Object for the value 15 of the controller Item.
      value: 15,
      targets: [ // Target states of items in the scene. Parameters explained later.
        { item: 'Florian_LED_Stripes', value: 'ON', required: true }
      ]
    }
  ]
};
```

##### Create the Scene Engine

```javascript
const { rulesx } = require('@hotzware/openhab-tools');
rulesx.createSceneEngine(sceneDefinition);
```

See [JSDoc: createSceneEngine()](https://florian-h05.github.io/openhab-js-tools/rulesx.html#.createSceneEngine) for full API documentation.

#### `createRainAlarmRule`

Create a rule that issues alerts for open windows and doors when its raining.

It is able to additionally check wind speed thresholds before issuing alerts, as e.g. for tilted windows, high wind speeds can push the rain through the open part.
Once a condition for an alert is not fulfilled any more, the alert is revoked.
How alerts are sent and revoked is configurable, as well as the alert message.
The message can even depend on the state of the window or door, i.e. is the window tilted or fully open.

```js
const { rulesx } = require('@hotzware/openhab-tools');
rulesx.alerting.createRainAlarmRule({
  sendAlertCallback: (id, msg) => {
    actions.notificationBuilder(msg).withReferenceId('rainalarm-' + id).send();
  },
  revokeAlertCallback: (id) => {
    actions.notificationBuilder().withReferenceId('rainalarm-' + id).hide().send();
  },
  rainalarmItemName: 'RainSensor',
  rainalarmActiveState: 'ON',
  contactGroupName: 'gRainalarm',
  messagePattern: 'Alert! It is raining and %LABEL is open!',
  windspeedItemName: 'WindSpeed',
  contactLevelToWindspeed: [
    { contactLevel: 0.3, treshold: Quantity('12 m/s') },
    { contactLevel: 0.5, treshold: Quantity('7 m/s') }
  ]
});
```

See [JSDoc: createRainAlarmRule()](https://florian-h05.github.io/openhab-js-tools/rulesx.html#.createRainAlarmRule) for full API documentation.

#### `createTemperatureAlarmRule`

Create a rule that issues alerts based on a temperature condition for open windows and doors. 

Similarly to the [`createRainAlarmRule](#createrainalarmrule), it handles issuing and revocation of alerts.
It is even more configurable, with optional alerting delays, the message and additional conditions per Item being supported through the required callbacks.
The `createTemperatureAlarmRule` function returns another function that can be used to mute alerts for specific contact Items for a given duration.

```js
const { rulesx } = require('@hotzware/openhab-tools');
const muteAlert = rulesx.alerting.createTemperatureAlarmRule({
  name: 'Frost Alarm',
  sendAlertCallback: (id, msg) => {
    actions.notificationBuilder(msg).withReferenceId('frostalarm-' + id).send();
  },
  revokeAlertCallback: (id) => {
    actions.notificationBuilder().withReferenceId('frostalarm-' + id).hide().send();
  },
  temperatureItemName: 'OutsideTemperature',
  contactGroupName: 'gFrostalarm',
  alarmConditionCallback: (temperature) => {
    return temperature.lessThanOrEqual('12 °C');
  },
  delayCallback: (temperature, contactLevel) => {
    let delay = 10; // base delay
    if (temperature.greaterThan('2 °C')) delay += 10; // add 10 minutes if warning only
    if (contactLevel === 0.5) delay += 5; // add 5 minutes if tilted or large ventilation
    if (contactLevel === 0.3) delay += 10; // add 10 minutes if small ventilation
    return delay;
  },
  messagePatternCallback: (temperature, contactLevel) => {
    if (temperature.greaterThan('2 °C')) return 'Warning: Close %LABEL, it is cold outside and it has been open long enough.';
    return 'Frost Alert: Close %LABEL, it has been open long enough!';
  },
  perItemConditionCallback: (temperature, item) => {
    // validate that inside it is at least two degress Celsius warmer than outside
    const insideTemperature = items.getItem(item.name.split('_')[0] + '_Temperature', true)?.quantityState;
    if (!insideTemperature) return true;
    const difference = insideTemperature.subtract(temperature);
    return difference.greaterThanOrEqual('2 °C');
  }
});

// Mute alerts for LivingRoom_Window for 10 minutes
muteAlert('LivingRoom_Window_Contact', 10);
```

See [JSDoc: createTemperatureAlarmRule()](https://florian-h05.github.io/openhab-js-tools/rulesx.html#.createTemperatureAlarmRule) for full API documentation.

#### `AlertManager`

The powerful class behind the alerting rules, managing alerts throughout their entire lifecylce.

See [JSDoc: AlertManager](https://florian-h05.github.io/openhab-js-tools/rulesx.AlertManager.html) for full API documentation.

### `ems`

Energy management functions.

#### `calculateOptimalChargeLimit`

Calculates the minimum charging power limit needed to bring a battery to its target State of Charge (SoC) exactly by the target time, based on a forecast of the surplus power.
Charging with this limit spreads the charging over the available time window instead of charging at full power early on.

The `surplusForecast` must be an array of persisted states of a power (surplus) Item, covering the time from now until the target time, with the forecast resolution determined from the first two entries.
Values can be `Number:Power` or plain `Number` Items.

```js
const { ems } = require('@hotzware/openhab-tools');
const { time, items } = require('openhab');
const now = time.ZonedDateTime.now();
const target = now.plusHours(6);
// Forecast of the surplus power (Solar - Consumption), e.g. from a forecast persistence service.
const surplusForecast = items.getItem('Surplus_Forecast').persistence.getAllStatesBetween(now, target);
// Charge from 40 % to 100 % by the target time, with a battery of 10.2 kWh.
const limit = ems.calculateOptimalChargeLimit(40, surplusForecast, 100, target, 10.2, false);
if (limit !== null) {
  items.getItem('Wallbox_Charging_Limit').sendCommand(limit);
}
```

Parameters:

| Parameter            | Default | Description                                                                                  |
|----------------------|---------|----------------------------------------------------------------------------------------------|
| `currentSoC`         |         | Current State of Charge in percent (0 - 100)                                                 |
| `surplusForecast`    |         | Array of forecasted surplus power (Solar - Consumption) in kW as persisted states            |
| `targetSoC`          | `100`   | Target State of Charge in percent (0 - 100)                                                  |
| `targetTime`         |         | `time.ZonedDateTime` by which the target State of Charge should be reached                   |
| `batteryCapacityKWh` | `10.2`  | Total capacity of the battery in kWh                                                         |
| `includeConsumption` | `false` | If `true`, negative surplus (house consumption) reduces the energy available for charging    |

The function returns a `Quantity` with the charging power limit, or `null` if no limit is needed (the battery reaches the target anyway or is already at target),
the target time is in the past, or there is no forecast data for the time window.

See [JSDoc: calculateOptimalChargeLimit()](https://florian-h05.github.io/openhab-js-tools/ems.html#.calculateOptimalChargeLimit) for full API documentation.

### `thingsx`

- `createReEnableThingWithItemRule`: Creates a rule that re-enables a Thing on command `ON` to a given Item.
- `createThingStatusToItemRule`: Creates a rule that posts Thing statuses to String Items.
- `createThingStatusNotificationRule`: Creates a rule that sends a notification when a Thing goes offline and back online.
- `reEnableThing`: Re-enables a Thing by first disabling and then enabling it again.
- `MlscRestClient`: Class providing state fetching from and command sending to [music_led_strip_control](https://github.com/TobKra96/music_led_strip_control).

See [JSDoc: thingsx](https://florian-h05.github.io/openhab-js-tools/thingsx.html) for full API documentation.
