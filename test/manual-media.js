"use strict";

const video = document.querySelector("video");
let objectURL;
let audio;
let animation;

function releaseMedia() {
  if (video.srcObject) {
    video.srcObject.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    cancelAnimationFrame(animation);
    audio.close();
  }
  if (objectURL) {
    URL.revokeObjectURL(objectURL);
    objectURL = null;
    video.removeAttribute("src");
  }
}

document.querySelector("input").addEventListener("change", async event => {
  const [file] = event.target.files;
  if (file) {
    releaseMedia();
    objectURL = URL.createObjectURL(file);
    video.src = objectURL;
    await video.play();
  }
});

document.querySelector("button").addEventListener("click", async () => {
  releaseMedia();
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const context = canvas.getContext("2d");
  function draw(time) {
    context.fillStyle = "#182333";
    context.fillRect(0, 0, 640, 360);
    context.fillStyle = "#ffffff";
    context.font = "32px sans-serif";
    context.fillText(`Live stream ${(time / 1000).toFixed(1)} s`, 32, 180);
    animation = requestAnimationFrame(draw);
  }
  draw(performance.now());

  // A silent audio track makes the video eligible for the native PiP toggle.
  audio = new AudioContext();
  const silence = audio.createConstantSource();
  silence.offset.value = 0;
  const destination = audio.createMediaStreamDestination();
  silence.connect(destination);
  silence.start();
  await audio.resume();

  const stream = canvas.captureStream(30);
  stream.addTrack(destination.stream.getAudioTracks()[0]);
  video.srcObject = stream;
  await video.play();
});
