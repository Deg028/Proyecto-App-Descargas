// Arranca Node.js móvil (libnode.so) con los argumentos que le pasa la app, y manda su salida al registro de Android
// (adb logcat -s ToneaNode). Basado en el ejemplo de nodejs-mobile.
#include <jni.h>
#include <android/log.h>
#include <pthread.h>
#include <unistd.h>
#include <cstdlib>
#include <cstring>
#include "node.h"

static int pipe_stdout[2], pipe_stderr[2];
static pthread_t thread_stdout, thread_stderr;
static const char *TAG = "ToneaNode";

static void *pump(void *arg) {
  int fd = *(int *)arg;
  int prio = fd == pipe_stderr[0] ? ANDROID_LOG_ERROR : ANDROID_LOG_INFO;
  char buf[2048];
  ssize_t n;
  while ((n = read(fd, buf, sizeof buf - 1)) > 0) {
    if (buf[n - 1] == '\n') --n;
    buf[n] = 0;
    __android_log_write(prio, TAG, buf);
  }
  return nullptr;
}

static int redirect_output() {
  setvbuf(stdout, nullptr, _IONBF, 0);
  setvbuf(stderr, nullptr, _IONBF, 0);
  if (pipe(pipe_stdout) == -1 || pipe(pipe_stderr) == -1) return -1;
  dup2(pipe_stdout[1], STDOUT_FILENO);
  dup2(pipe_stderr[1], STDERR_FILENO);
  if (pthread_create(&thread_stdout, nullptr, pump, &pipe_stdout[0]) == -1) return -1;
  if (pthread_create(&thread_stderr, nullptr, pump, &pipe_stderr[0]) == -1) return -1;
  pthread_detach(thread_stdout);
  pthread_detach(thread_stderr);
  return 0;
}

extern "C" JNIEXPORT jint JNICALL
Java_expo_modules_toneaengine_NodeBridge_startNode(JNIEnv *env, jobject, jobjectArray arguments) {
  jsize count = env->GetArrayLength(arguments);
  // Node.js necesita los argumentos seguidos en un solo bloque de memoria
  size_t total = 0;
  for (jsize i = 0; i < count; i++) {
    auto s = (jstring)env->GetObjectArrayElement(arguments, i);
    const char *c = env->GetStringUTFChars(s, nullptr);
    total += strlen(c) + 1;
    env->ReleaseStringUTFChars(s, c);
  }
  char *buffer = (char *)calloc(total, 1);
  char **argv = (char **)calloc(count + 1, sizeof(char *));
  char *pos = buffer;
  for (jsize i = 0; i < count; i++) {
    auto s = (jstring)env->GetObjectArrayElement(arguments, i);
    const char *c = env->GetStringUTFChars(s, nullptr);
    size_t len = strlen(c);
    memcpy(pos, c, len);
    argv[i] = pos;
    pos += len + 1;
    env->ReleaseStringUTFChars(s, c);
  }
  if (redirect_output() == -1) __android_log_write(ANDROID_LOG_ERROR, TAG, "No se pudo redirigir la salida de Node");
  return jint(node::Start(count, argv));
}
