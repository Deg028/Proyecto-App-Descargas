# youtubedl-android usa Jackson (reflexión) para leer la salida de yt-dlp: R8 no debe renombrar ni quitar nada de esto.
-keep class com.yausername.** { *; }
-keep class com.fasterxml.jackson.** { *; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-dontwarn com.fasterxml.jackson.**
-keep class org.apache.commons.** { *; }
-dontwarn org.apache.commons.**
# el puente con Node.js (JNI: el nombre de la clase y del método tienen que quedar igual)
-keep class expo.modules.toneaengine.** { *; }
