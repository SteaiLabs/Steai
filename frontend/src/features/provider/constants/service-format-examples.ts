export const serviceFormatExamples = [
  {
    label: "Image",
    inputFormat: { prompt: "a cat", width: 512, height: 512, n: 2, seed: "demo" },
    outputFormat: {
      ok: true,
      requestId: "<gateway-request-id>",
      model: "mock-image-v1",
      prompt: "a cat",
      images: [
        {
          url: "https://picsum.photos/seed/demo-0/512/512",
          width: 512,
          height: 512,
          seed: "demo-0"
        },
        {
          url: "https://picsum.photos/seed/demo-1/512/512",
          width: 512,
          height: 512,
          seed: "demo-1"
        }
      ],
      createdAt: "<ISO-timestamp>"
    }
  },
  {
    label: "Video",
    inputFormat: { prompt: "ocean waves", seed: "demo" },
    outputFormat: {
      ok: true,
      requestId: "<gateway-request-id>",
      model: "mock-video-v1",
      prompt: "ocean waves",
      video: {
        url: "https://test-videos.co.uk/vids/jellyfish/mp4/h264/360/Jellyfish_360_10s_1MB.mp4",
        mimeType: "video/mp4",
        title: "Jellyfish",
        durationSeconds: 10
      },
      latencyMs: 1834,
      createdAt: "<ISO-timestamp>"
    }
  },
  {
    label: "Echo",
    inputFormat: { message: "Hello from STEAI" },
    outputFormat: { message: "Hello from STEAI" }
  }
];
