import { readdirSync, readFileSync } from 'fs'
import { requestPost } from '../util/ts/api'

import { storage } from 'uxp'
import { reaction, toJS } from 'mobx'
import { AStore } from '../main/astore'

import comfyapi from './comfyapi'
import { base64UrlToBase64 } from '../util/ts/general'
import { app } from 'photoshop'
import settings_tab from '../settings/settings'
import { store as session_store } from '../session/session_store'
export enum InputTypeEnum {
    NumberField = 'NumberField',
    TextField = 'TextField',
    TextArea = 'TextArea',
    Menu = 'Menu',
    ImageBase64 = 'ImageBase64',
}
export interface ValidInput {
    [key: string]: any
    value: string | number
    label: string
    list?: any[]
    type: InputTypeEnum
    id?: string
}
export interface PhotoshopNode {
    inputs: ValidInput[]
    id: string
}

export interface ComfyUIConfig {
    [key: string]: any
    checkpoints: string[]
    samplers: string[]
    schedulers: string[]
}

export interface ComfyUINode {
    inputs: any
    class_type: string
}
// Assuming the json files are in a directory named 'native_workflows'
const dir = 'plugin:/typescripts/comfyui/native_workflows' // specify the directory containing the .json files
let workflows2: Record<string, any> = {}
// readdirSync(dir).forEach((file) => {
//     if (file.endsWith('.json')) {
//         const fileContent = readFileSync(`${dir}/${file}`, 'utf8')
//         const fileNameWithoutExtension = file.slice(0, -5)
//         workflows2[fileNameWithoutExtension] = JSON.parse(fileContent)
//     }
// })

export const store = new AStore({
    comfyui_valid_nodes: {} as any, // comfyui nodes like structure that contain all info necessary to create plugin ui elements
    uuids: {} as any,

    comfyui_output_images: [] as string[], //store the output images from generation
    comfyui_output_thumbnail_images: [] as string[], // store thumbnail size images
    comfyui_config: {} as ComfyUIConfig, // all config data like samplers, checkpoints ...etc
    workflow_path: '', // the path of an image that contains prompt information
    workflow_dir_path: '', // the path of the directory that contains all workflow files
    // workflows_paths: [] as string[],
    // workflows_names: [] as string[],
    workflows: {} as any,
    selected_workflow_name: '', // the selected workflow from the workflow menu
    current_prompt: {} as any, // current prompt extracted from the workflow
    thumbnail_image_size: 100,
    load_image_nodes: {} as any, //our custom loadImageBase64 nodes, we need to substitute comfyui LoadImage nodes with before generating a prompt
    // load_image_base64_strings: {} as any, //images the user added to the plugin comfy ui
    object_info: undefined as any,
    current_prompt2: {} as any,
    current_prompt2_output: {} as any,
    output_thumbnail_image_size: {} as Record<string, number>,

    uploaded_images_base64_url: [] as string[],
    current_uploaded_image: {} as Record<string, string>, //key: node_id, value: base64_url; only used in UI to show the selected images for LoadImage nodes
    current_uploaded_video: {} as Record<string, string>,
    uploaded_images_list: [] as string[], // store an array of all images in the comfy's input directory
    uploaded_video_list: [] as string[], // store the name of .gif and .mp4 videos in comfy's input directory and subcategories
    nodes_order: [] as string[], // nodes with smaller index will be rendered first,
    can_edit_nodes: false as boolean,
    nodes_label: {} as Record<string, string>,

    workflows2: workflows2 as Record<string, any>,
    workflows2_id: {} as Record<string, any>,
    user_custom_workflow: {} as Record<string, any>,
    progress_value: 0,
    is_random_seed: {} as Record<string, boolean>,
    last_moved: undefined as string | undefined, // the last node that has been moved in the edit mode

    base64_to_uploaded_images_names: {} as Record<string, any>,
    can_generate: true as boolean,
    infinite_loop: false as boolean,
    output_node_fixed_height: {} as Record<string, boolean>,
    lastCall: 0 as number,
    // sync_from_canvas: {} as Record<string, boolean>,
    loadImage_loading_method: {} as Record<string, ImageLoadingMethod>,
    muses_token: storage.localStorage.getItem('muses_token') as string | null,
    session_id: '' as string
})

export async function fetchData() {
    try {
        let url = settings_tab.store.data.comfy_url
        if (settings_tab.store.data.muses_token || settings_tab.store.data.email) {
            url = settings_tab.store.data.workflow_url
        } else {
            console.error('请输入邮箱或token')
            return;
        }
        const res = await fetch(url,{
            headers: {
                'x-access-token': settings_tab.store.data.muses_token,
                'email': settings_tab.store.data.email,
                'token': settings_tab.store.data.inner_token,
                'ps-req-id': session_store.data.comfy_session_id,
                'ps-config-id': session_store.data.current_workflow_id,
            }
        });
        const resj = await res.json();
        console.log('Fetched data:', resj);
        if (resj.code) {
            return
        }
        store.data.workflows2 = {}
        for (const item of resj.data) {
            try {
                const response = await fetch(item.url);
                const workflowData = await response.json();
                store.updateProperty('workflows2', { 
                    ...store.data.workflows2, 
                    [item.name]: workflowData 
                });
                store.updateProperty('workflows2_id', { 
                    ...store.data.workflows2_id, 
                    [item.name]: item.id 
                });
                console.log(`成功加载工作流: ${item.name}`);
            } catch (error) {
                console.error(`加载工作流 ${item.name} 时出错:`, error);
            }
        }

    } catch (error) {
        console.error('Error fetching data:', error);
    }
}

interface ImageLoadingMethod {
    method: 'Manual' | 'Sync From Whole Canvas' | 'Sync From a Layer'
    data?: { layer_id?: number }
}
interface Workflow {}
export function getNodes(workflow: Workflow) {
    // Object.values(workflow).forEach((node) => {
    //     console.log(node.class_type)
    // })
    return Object.entries(workflow)
}

export enum ComfyInputType {
    TextField = 'TextField',
    TextArea = 'TextArea',
    Menu = 'Menu',
    Number = 'Number',
    Slider = 'Slider',
    BigNumber = 'BigNumber',
    TextFieldNumber = 'TextFieldNumber',
    Skip = 'Skip',
    Seed = 'Seed',
    CheckBox = 'CheckBox',
}
export enum ComfyNodeType {
    LoadImage = 'LoadImage',
    LoadVideo = 'LoadVideo',
    Normal = 'Normal',
    Skip = 'Skip',
}

interface ComfyOutputImage {
    filename: string
    subfolder: string
    type: string
}

export function getNodeType(node_name: any) {
    let node_type: ComfyNodeType = ComfyNodeType.Normal
    switch (node_name) {
        case 'LoadImage':
            node_type = ComfyNodeType.LoadImage
            break
        case 'LoadVideo':
            node_type = ComfyNodeType.LoadVideo
            break

        default:
            break
    }
    return node_type
}
export function parseComfyInput(
    name: string,
    input_info: any,
    prompt_value: any // the default value, set in the prompt api
): {
    type: ComfyInputType
    config: any
} {
    let input_type: ComfyInputType = ComfyInputType.Skip
    let input_config = input_info?.[1] || void 0
    if (input_info === undefined) {
        return { type: input_type, config: input_config }
    }

    try {
        const value = input_info[0]

        if (
            (name === 'seed' || name === 'noise_seed') &&
            !Array.isArray(prompt_value)
        ) {
            input_type = ComfyInputType.Seed // similar to big number
            input_config = input_info[1]
        } else if (typeof value === 'string') {
            if (value === 'FLOAT' && !Array.isArray(prompt_value)) {
                if (Number.isSafeInteger(input_config?.max)) {
                    input_type = ComfyInputType.Slider
                    input_config = input_info[1]
                } else {
                    input_type = ComfyInputType.TextFieldNumber
                    input_config = input_info[1]
                }
            } else if (value === 'INT' && !Array.isArray(prompt_value)) {
                if (input_info[1].max > Number.MAX_SAFE_INTEGER) {
                    input_type = ComfyInputType.BigNumber
                    input_config = input_info[1]
                } else {
                    input_type = ComfyInputType.TextFieldNumber
                    input_config = input_info[1]
                }
            } else if (value === 'STRING' && !Array.isArray(prompt_value)) {
                if (input_info[1]?.multiline) {
                    input_type = ComfyInputType.TextArea
                    input_config = input_info[1]
                } else {
                    input_type = ComfyInputType.TextField
                    input_config = input_info[1]
                }
            } else if (value === 'BOOLEAN' && !Array.isArray(prompt_value)) {
                input_type = ComfyInputType.CheckBox
                input_config = input_info[1]
            }
        } else if (Array.isArray(value)) {
            input_type = ComfyInputType.Menu
            input_config = value
        }
    } catch (e) {
        console.error(
            `name:${name},
    input_info:${input_info},
    prompt_value:${prompt_value}`,
            e
        )
    }
    return { type: input_type, config: input_config }
}

export function makeHtmlInput() {}

async function getHistory(prompt_id: string) {
    while (true) {
        const res = await comfyapi.comfy_api.queue()
        if (res.queue_pending.length || res.queue_running.length) {
            await new Promise((resolve) => setTimeout(resolve, 500))
        } else {
            break
        }
        await new Promise((resolve) => setTimeout(resolve, 500))
    }
    const history = await comfyapi.comfy_api.getHistory(prompt_id)
    return history
}
export async function postPromptAndGetBase64JsonResult(
    prompt: Record<string, any>,
    separated_output_nodes: string[] = []
): Promise<{
    outputs: Record<string, any> | undefined
    separated_outputs: Record<string, any> | undefined
}> {
    try {
        const res = await comfyapi.comfy_api.prompt(prompt)
        if (!res) {
            throw new Error(
                `Unable to establish a connection to ComfyUI at the provided address: ${comfyapi.comfy_api.comfy_url}. Please ensure that ComfyUI is online and the URL is correct.`
            )
        }
        if (res.error) {
            const readable_error = comfyapi.comfy_api.getReadableError(res)
            throw new Error(readable_error)
        }
        const prompt_id = res.prompt_id
        const history = await getHistory(prompt_id)
        if (history.code) {
            throw new Error(
                `账号无权限，请重新认证`
            )
        }
        const promptInfo = history[prompt_id]
        if (Object.keys(promptInfo.outputs).length === 0) {
            throw new Error(
                `No images were generated. Please check the ComfyUI console for potential errors.`
            )
        }

        const { outputs, separated_outputs } =
            await mapComfyOutputToStoreOutput(
                promptInfo.outputs,
                separated_output_nodes
            )
        //         // [4][0] for output id.
        //         const fileName = promptInfo.outputs[promptInfo.prompt[4][0]].images[0].filename
        //         const resultB64 = await ComfyApi.view(this, fileName);
        //         resultImages.push(resultB64)
        //         if (option.imageFinishCallback) {
        //             try { option.imageFinishCallback(resultB64, index) } catch (e) { }
        //         }
        // }
        return { outputs, separated_outputs }
    } catch (e) {
        console.error(e)
        app.showAlert(`${e}`)
        throw e
    }
}
export const getFileFormat = (fileName: string): string =>
    fileName.includes('.') ? fileName.split('.').pop()! : ''

export async function base64UrlFromComfy({
    filename,
    type,
    subfolder,
}: ComfyOutputImage) {
    const base64 = await comfyapi.comfy_api.view(filename, type, subfolder)
    return base64Url(base64, getFileFormat(filename))
}
export function base64UrlFromFileName(base64: string, filename: string) {
    return base64Url(base64, getFileFormat(filename))
}
export function base64Url(base64: string, format: string = 'png') {
    return `data:image/${format};base64,${base64}`
}
export function generatePrompt(prompt: Record<string, any>) {
    prompt
}
export function updateOutput(output: any, output_store_obj: any) {
    // store.data.current_prompt2_output[26] = [image, image]
    output_store_obj = output
}

export async function mapComfyOutputToStoreOutput(
    comfy_output: Record<string, any>,
    separated_output_nodes: string[] = []
) {
    const outputs: Record<string, any> = {}
    const separated_outputs: Record<string, any> = {}

    for (let key in comfy_output) {
        let base64_url_list = await Promise.all(
            (Object.values(comfy_output[key]).flat() as ComfyOutputImage[]).map(
                async (output: ComfyOutputImage) => {
                    try {
                        if (['png'].includes(extractFormat(output.filename))) {
                            return await base64UrlFromComfy(output)
                        } else if (
                            ['gif'].includes(extractFormat(output.filename))
                        ) {
                            const url = `${comfyapi.comfy_api.comfy_url}/view?subfolder=${output.subfolder}&type=${output.type}&filename=${output.filename}`
                            return url
                        }
                    } catch (e) {
                        console.warn(output, e)
                        return ''
                    }
                }
            )
        )
        base64_url_list = base64_url_list.filter((item) => item !== '') // Filter out empty strings

        if (separated_output_nodes.includes(key)) {
            separated_outputs[key] = [
                ...(separated_outputs[key] || []),
                ...base64_url_list,
            ]
        } else {
            outputs[key] = [...(outputs[key] || []), ...base64_url_list]
        }
    }

    return { outputs, separated_outputs }
}

interface LooseObject {
    [key: string]: any
}

function isSameStructure(obj1: LooseObject, obj2: LooseObject): boolean {
    // Get keys
    const keys1 = Object.keys(obj1)
    const keys2 = Object.keys(obj2)

    // Check if both objects have the same number of keys
    if (keys1.length !== keys2.length) {
        return false
    }

    // Check if all keys in obj1 exist in obj2 and have the same structure
    for (let i = 0; i < keys1.length; i++) {
        const key = keys1[i]

        // Check if the key exists in obj2
        if (!obj2.hasOwnProperty(key)) {
            return false
        }

        // If the value of this key is an object, check their structure recursively
        if (
            typeof obj1[key] === 'object' &&
            obj1[key] !== null &&
            typeof obj2[key] === 'object' &&
            obj2[key] !== null
        ) {
            if (!isSameStructure(obj1[key], obj2[key])) {
                return false
            }
        }
    }

    // If all checks passed, the structures are the same
    return true
}

function extractFormat(input: string) {
    let format: string = ''
    if (input.includes('data:')) {
        // Case for dataURL
        format = input.split(':')[1].split(';')[0].split('/')[1]
    } else if (input.includes('.')) {
        // Case for file name with extension
        format = input.split('.').pop() || ''
    } else {
        throw `input doesn't have an extension. input:${input}`
    }
    return format
}

async function uploadImagePost(
    buffer: any,
    file_name: string,
    type: string = 'input',
    subfolder: string = 'Auto-Photoshop-SD'
) {
    try {
        const full_url = comfyapi.comfy_api.comfy_url + '/upload/image'
        var formData = new FormData()

        const myHeaders = new Headers()
        myHeaders.append('x-access-token', settings_tab.store.data.muses_token)
        myHeaders.append('email', settings_tab.store.data.email)
        myHeaders.append('token', settings_tab.store.data.inner_token)
        myHeaders.append('ps-req-id', session_store.data.comfy_session_id)
        myHeaders.append('ps-config-id', session_store.data.current_workflow_id)
        formData.append('image', buffer, file_name)
        formData.append('type', type)
        formData.append('subfolder', subfolder)
        var requestOptions = {
            method: 'POST',
            headers: myHeaders,
            body: formData,
        }
        //@ts-ignore
        const res = await fetch(full_url, requestOptions)

        console.log(res.status, full_url)

        const contentType = res.headers.get('Content-Type')

        if (contentType?.indexOf('json') != -1) {
            return res.json()
        } else {
            if (res.status == 200) {
                return res.arrayBuffer()
            } else {
                return res.text()
            }
        }
    } catch (e) {
        console.error(e)
    }
}
async function uploadImage(
    b_from_disk = false,
    imgBase64: string,
    type = 'input'
) {
    try {
        let content, name
        if (b_from_disk) {
            const res = await readFile()
            content = res.content
            name = res.name
        } else {
            //from canvas
            //@ts-ignore
            const buffer = _base64ToArrayBuffer(imgBase64)
            content = buffer
            name = 'buffer.png'
        }

        // console.log('content: ', content)
        // console.log('name: ', name)

        const uploaded_image = await uploadImagePost(
            content,
            name,
            type,
            'Auto-Photoshop-SD'
        )
        return uploaded_image
    } catch (e) {
        console.error(e)
    }
}

async function readFile() {
    const entry = await storage.localFileSystem.getFileForOpening() // Prompts the user to select a file
    // const contents = await entry.read('binary') // Reads the file as a string
    const contents = await entry.read({
        format: storage.formats.binary,
    })
    return { content: contents, name: entry.name }
}

function getRandomBigIntApprox(min: bigint, max: bigint): bigint {
    min = BigInt(min)
    max = BigInt(max)
    const range = Number(max - min)
    const rand = Math.floor(Math.random() * range)
    return BigInt(rand) + min
}
function runRandomSeedScript() {
    Object.entries(toJS(store.data.is_random_seed)).forEach(
        ([node_id, is_random]) => {
            if (is_random) {
                const random_seed: bigint = getRandomBigIntApprox(
                    0n,
                    18446744073709552000n
                )
                Object.keys(store.data.current_prompt2[node_id].inputs).forEach(
                    (name: string) => {
                        if (['seed', 'noise_seed'].includes(name)) {
                            store.data.current_prompt2[node_id].inputs[name] =
                                random_seed.toString()
                            // Usage
                        }
                    }
                )
            }
        }
    )
}
async function maskExpansion(
    base64_mask: string,
    expansion: number,
    blur: number
) {
    const prompt = {
        '1': {
            inputs: {
                mask: base64_mask,
                expansion: expansion,
                blur: blur,
            },
            class_type: 'MaskExpansion',
        },
        '6': {
            inputs: {
                images: ['1', 0],
            },
            class_type: 'PreviewImage',
        },
    }
    try {
        var { outputs, separated_outputs } =
            await postPromptAndGetBase64JsonResult(prompt)
        if (outputs) {
            const expanded_mask = outputs['6'][0]
            return base64UrlToBase64(expanded_mask)
        }
        // html_manip.setInitImageMaskSrc(expanded_mask)
    } catch (e) {
        console.error(e)
        outputs = undefined
        separated_outputs = undefined
    }
    return base64_mask
}
export default {
    fetchData,
    uploadImage,
    uploadImagePost,
    getNodes,
    parseComfyInput,
    getNodeType,
    base64Url,
    getFileFormat,
    base64UrlFromComfy,
    generatePrompt,
    updateOutput,
    getHistory,
    mapComfyOutputToStoreOutput,
    postPromptAndGetBase64JsonResult,
    isSameStructure,
    extractFormat,
    getRandomBigIntApprox,
    runRandomSeedScript,
    maskExpansion,
    workflows2,
    ComfyInputType,
    ComfyNodeType,
    store,
}
