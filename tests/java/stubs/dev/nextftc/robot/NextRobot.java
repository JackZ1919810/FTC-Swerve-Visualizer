package dev.nextftc.robot;

import java.util.Collections;
import java.util.Set;

public interface NextRobot {
    default void periodic() {}
    default Set<Mechanism> getMechanisms() { return Collections.emptySet(); }
}
