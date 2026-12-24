package dev.nextftc.robot.opmode;

import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;

@Retention(RetentionPolicy.RUNTIME)
public @interface NextAutonomous {
    String name() default "";
    String group() default "";
    String preselectTeleop() default "";
}
