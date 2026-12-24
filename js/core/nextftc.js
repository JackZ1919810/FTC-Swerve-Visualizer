/*
 * The NextFTC command groups the exported autos use, with the same loop behavior as dev.nextftc:core 1.1.0:
 * a group runs a child's update(), then asks isDone(); a finished child is stopped and the next one is started
 * in the same loop, but only gets its first update() in the next loop.
 */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};

  class SequentialGroup {
    constructor(...children) {
      this.children = children;
      this.index = 0;
    }

    start() { this.children[0].start(); }

    update() {
      const child = this.children[this.index];
      child.update();
      if (!child.isDone()) return;
      child.stop(false);
      this.index += 1;
      if (this.index < this.children.length) this.children[this.index].start();
    }

    isDone() { return this.index >= this.children.length; }

    stop(interrupted) {
      if (this.index < this.children.length) this.children[this.index].stop(interrupted);
      this.index = 0;
    }
  }

  /** Ends when every child has ended. */
  class ParallelGroup {
    constructor(...children) {
      this.children = children;
      this.running = children.map(() => true);
    }

    start() {
      this.running.fill(true);
      this.children.forEach((c) => c.start());
    }

    update() {
      this.children.forEach((child, i) => {
        if (!this.running[i]) return;
        child.update();
        if (child.isDone()) {
          child.stop(false);
          this.running[i] = false;
        }
      });
    }

    isDone() { return this.running.every((r) => !r); }

    /** NextFTC stops every child here, also the ones that already ended. */
    stop(interrupted) { this.children.forEach((c) => c.stop(interrupted)); }
  }

  /** Ends when the first child ends: what command.endAfter(seconds) builds. */
  class ParallelRaceGroup extends ParallelGroup {
    isDone() { return this.running.some((r) => !r); }
  }

  /** Ends when the first child given (the deadline) ends. */
  class ParallelDeadlineGroup extends ParallelGroup {
    isDone() { return this.children[0].isDone(); }
  }

  class Delay {
    constructor(seconds, clock) {
      this.nanos = seconds * 1e9;
      this.clock = clock;
    }

    start() { this.startNanos = this.clock.nanoTime(); }
    update() {}
    isDone() { return this.clock.nanoTime() - this.startNanos >= this.nanos - 1; }   // 1 ns for rounding
    stop() {}
  }

  class WaitUntil {
    constructor(condition) { this.condition = condition; }
    start() {}
    update() {}
    isDone() { return this.condition(); }
    stop() {}
  }

  SV.nextftc = { SequentialGroup, ParallelGroup, ParallelRaceGroup, ParallelDeadlineGroup, Delay, WaitUntil };
})(typeof window !== 'undefined' ? window : globalThis);
