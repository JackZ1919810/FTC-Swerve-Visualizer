package dev.nextftc.robot.opmode;

import com.pedropathing.ivy.Command;
import com.pedropathing.ivy.CommandBuilder;
import com.pedropathing.ivy.Scheduler;
import com.pedropathing.ivy.behaviors.BlockedBehavior;
import com.pedropathing.ivy.behaviors.ConflictBehavior;
import com.pedropathing.ivy.behaviors.InterruptedBehavior;
import com.qualcomm.robotcore.hardware.HardwareMap;
import dev.nextftc.robot.Mechanism;
import dev.nextftc.robot.NextRobot;
import harness.TestOpMode;
import java.util.HashSet;
import java.util.Set;

/** The order of BoundNextOpMode.runOpMode() and its hooks in dev.nextftc.v2:robot:0.4.0. */
public abstract class NextOpMode implements TestOpMode {
    public final HardwareMap hardwareMap = TestOpMode.HARDWARE;
    private final NextRobot robot;
    private final Set<Command> defaults = new HashSet<>();

    public NextOpMode(NextRobot robot, OpModeHook... hooks) { this.robot = robot; }

    public void disabledPeriodic() {}
    public void start() {}
    public void periodic() {}
    public void end() {}

    @Override
    public void testInit() { disabledPeriodic(); }   // the constructor already ran

    @Override
    public void testStart() {
        for (Mechanism mechanism : robot.getMechanisms()) {
            Command wanted = mechanism.getDefaultCommand();
            Command command = new CommandBuilder().requiring(wanted.requirements()).requiring(mechanism)
                    .setPriority(Integer.MIN_VALUE)
                    .setInterruptedBehavior(InterruptedBehavior.SUSPEND)
                    .setConflictBehavior(ConflictBehavior.QUEUE)
                    .setBlockedBehavior(BlockedBehavior.QUEUE)
                    .setStart(wanted::start).setExecute(wanted::execute).setEnd(wanted::end).setDone(wanted::done);
            command.schedule();
            defaults.add(command);
        }
        start();
    }

    @Override
    public boolean testLoop() {
        periodic();
        robot.periodic();
        robot.getMechanisms().forEach(Mechanism::periodic);
        Scheduler.execute();
        return defaults.stream().noneMatch(Scheduler::isRunning);   // the default command is back: the auto is over
    }

    @Override
    public void testStop() {
        end();
        Scheduler.reset();
    }
}
