export interface GPUDescriptor {
  layout?: object | string;
  vertex?: object;
  fragment?: object;
  primitive?: object;
  entries?: object[];
  colorAttachments?: object[];
  device?: GPUDeviceHandle;
  format?: string;
  alphaMode?: string;
  powerPreference?: string;
}

export interface GPUBindGroupHandle {
  readonly label?: string;
}

export interface GPUBufferHandle {
  destroy(): void;
}

export interface GPUPipelineHandle {
  getBindGroupLayout(index: number): object;
}

export interface GPUQueueHandle {
  writeBuffer(
    buffer: GPUBufferHandle,
    offset: number,
    data: ArrayBufferView,
    dataOffset?: number,
    size?: number,
  ): void;
  submit(commands: object[]): void;
}

export interface GPUPassHandle {
  setPipeline(pipeline: GPUPipelineHandle): void;
  setBindGroup(index: number, group: GPUBindGroupHandle): void;
  setVertexBuffer(slot: number, buffer: GPUBufferHandle): void;
  draw(vertices: number, instances?: number, firstVertex?: number, firstInstance?: number): void;
  end(): void;
}

export interface GPUDeviceHandle {
  queue: GPUQueueHandle;
  lost: Promise<{ message: string; reason?: string }>;
  createShaderModule(descriptor: { code: string }): object;
  createBuffer(descriptor: { size: number; usage: number }): GPUBufferHandle;
  createRenderPipelineAsync(descriptor: GPUDescriptor): Promise<GPUPipelineHandle>;
  createBindGroup(descriptor: GPUDescriptor): GPUBindGroupHandle;
  createCommandEncoder(): {
    beginRenderPass(descriptor: GPUDescriptor): GPUPassHandle;
    finish(): object;
  };
  pushErrorScope(filter: string): void;
  popErrorScope(): Promise<object | null>;
  destroy(): void;
}

export interface GPUContextHandle {
  configure(config: GPUDescriptor): void;
  getCurrentTexture(): { createView(): object };
  unconfigure(): void;
}

export interface GPUNavigatorHandle {
  requestAdapter(
    options?: GPUDescriptor,
  ): Promise<{ requestDevice(): Promise<GPUDeviceHandle> } | null>;
  getPreferredCanvasFormat(): string;
}

export const GPU_BUFFER_USAGE = { VERTEX: 0x20, UNIFORM: 0x40, COPY_DST: 0x08 } as const;
