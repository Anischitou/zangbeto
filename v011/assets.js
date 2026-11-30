const directory = new URL('./assets/', import.meta.url);

async function request(file) {
  const response = await fetch(new URL(file, directory));
  if (!response.ok) throw new Error(file + ' (HTTP ' + response.status + ')');
  return response;
}

export function loadImage(file) {
  const image = new Image();
  image.src = new URL(file, directory);
  return image.decode().then(() => image, () => {
    throw new Error('Image illisible : ' + file);
  });
}

export async function loadScene() {
  const names = await (await request('scene.json')).json();
  return Promise.all(names.map(async name => [name, await loadImage(name + '.webp')]));
}

export async function loadRunCache() {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('La décompression gzip requiert un navigateur plus récent');
  }
  const response = await request('course.bin.gz');
  try {
    return await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  } catch (error) {
    throw new Error('Cache de course illisible', { cause: error });
  }
}
