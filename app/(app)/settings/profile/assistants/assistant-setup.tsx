'use client'

import { ArrowUpRight, Check, Copy } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

const endpoint = 'https://mcp.doscientos.es/mcp'
const assistants = {
  Claude: {
    url: 'https://claude.ai/customize/connectors/yours',
    action: 'Abrir conectores de Claude',
    note: 'Para usarlo en el iPad, configura la conexión en la web y abre la app de Claude con la misma cuenta.',
    setup:
      'En Conectores, elige Añadir → Personalizado → Web. Ponle el nombre Doscientos y pega la URL. Selecciona OAuth y la identidad publicada de Claude.',
  },
  ChatGPT: {
    url: 'https://chatgpt.com/',
    action: 'Abrir ChatGPT en la web',
    note: 'Necesitas permisos para añadir servidores MCP en ChatGPT Business, Enterprise o Edu. Esta opción solo está disponible en la web.',
    setup:
      'En Plugins, pulsa + y elige Añadir servidor MCP personalizado. Escribe Doscientos, pega la URL y selecciona OAuth. Revisa las herramientas antes de crear el plugin.',
  },
  Codex: {
    note: 'Configúralo en el ordenador donde usas Codex.',
    setup:
      'En Ajustes → Servidores MCP, añade un servidor HTTP con el nombre doscientos_mcp y pega la URL. Si ya existe, sustituye la configuración local. Guarda los cambios e inicia sesión.',
  },
}

export function AssistantSetup() {
  const [selected, setSelected] = useState<keyof typeof assistants>('Claude')
  const [copy, setCopy] = useState<'idle' | 'done' | 'error'>('idle')
  const assistant = assistants[selected]

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(endpoint)
      setCopy('done')
    } catch {
      setCopy('error')
    }
  }

  return (
    <Card>
      <CardContent className="flex min-w-0 flex-col gap-5 pt-6 text-sm">
        <fieldset aria-label="Elige tu asistente" className="flex min-w-0 flex-wrap gap-2">
          {Object.keys(assistants).map((name) => (
            <Button
              key={name}
              type="button"
              className="min-h-10"
              size="sm"
              variant={selected === name ? 'secondary' : 'outline'}
              aria-pressed={selected === name}
              onClick={() => setSelected(name as keyof typeof assistants)}
            >
              {name}
            </Button>
          ))}
        </fieldset>
        <p className="text-muted-foreground" aria-live="polite">
          {assistant.note}
        </p>
        <section className="space-y-2">
          <h2 className="font-semibold">1. Copia la URL del servidor MCP</h2>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 rounded-md bg-muted px-3 py-2.5 text-xs break-all select-all">
              {endpoint}
            </code>
            <Button className="min-h-10" variant="outline" onClick={() => void copyUrl()}>
              {copy === 'done' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              <span aria-live="polite">{copy === 'done' ? 'URL copiada' : 'Copiar URL'}</span>
            </Button>
          </div>
          {copy === 'error' && <p role="alert">Selecciona la URL y cópiala manualmente.</p>}
        </section>
        <section className="space-y-2 border-t pt-5">
          <h2 className="font-semibold">2. Añade Doscientos en {selected}</h2>
          <p className="max-w-prose leading-relaxed">{assistant.setup}</p>
          {'url' in assistant && (
            <Button asChild className="h-auto min-h-10 whitespace-normal">
              <a href={assistant.url} target="_blank" rel="noopener noreferrer">
                {assistant.action}
                <ArrowUpRight aria-hidden="true" />
              </a>
            </Button>
          )}
        </section>
        <section className="space-y-2 border-t pt-5">
          <h2 className="font-semibold">3. Autoriza con Google</h2>
          <p className="max-w-prose leading-relaxed">
            Usa la cuenta de Google con la que entras al backoffice. Al volver a {selected}, prueba
            a preguntar «¿Cuántos leads tenemos en cada etapa?».
          </p>
          <p className="max-w-prose leading-relaxed">
            Para registrar o editar gastos, marca el permiso de gastos y completa la verificación en
            dos pasos. Marca también el permiso de Gmail si quieres buscar justificantes en tu
            correo de Doscientos. Si ya tenías una conexión, vuelve a autorizarla para añadir estos
            permisos.
          </p>
          {selected === 'ChatGPT' && (
            <p className="max-w-prose leading-relaxed">
              Adjunta una factura en PDF, JPEG o PNG al chat y pide que registre el gasto. ChatGPT
              te preguntará por los datos obligatorios que falten.
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Si caduca la autorización, vuelve a conectar desde {selected}. El acceso dura hasta 30
            días.
          </p>
        </section>
      </CardContent>
    </Card>
  )
}
