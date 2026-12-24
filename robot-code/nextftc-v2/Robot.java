package org.firstinspires.ftc.teamcode;

import dev.nextftc.robot.Mechanism;
import dev.nextftc.robot.NextRobot;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import org.firstinspires.ftc.teamcode.swerve.SwerveDrivetrain;

/**
 * Every mechanism of the robot. NextFTC creates it once and hands it to the OpModes.
 * There must be exactly one class that implements NextRobot.
 */
public class Robot implements NextRobot {
    public final SwerveDrivetrain drive = new SwerveDrivetrain();
    // TODO: your mechanisms, for example
    // public final Shooter shooter = new Shooter();

    /** Only the mechanisms in this set get their periodic() called. */
    @Override
    public Set<Mechanism> getMechanisms() {
        // TODO: add your mechanisms: Arrays.asList(drive, shooter)
        return new HashSet<>(Arrays.asList(drive));
    }
}
