export type NdaClauseTemplate = {
  /** Stable key so the editor can reset a clause to its default text. */
  id: string
  title: string
  /** May contain {{finalidad}} and {{plazo}}, replaced when the NDA is created. */
  body: string
}

/** Placeholders the editor documents for the user. */
export const NDA_PLACEHOLDERS = ['{{finalidad}}', '{{plazo}}'] as const

/**
 * Standard clauses of the mutual NDA. They are the starting point of the NDA
 * creator: the user can edit, remove or add clauses before issuing it.
 * Titles carry no number; numbering is applied when the document is built.
 */
export const DEFAULT_NDA_CLAUSES: NdaClauseTemplate[] = [
  {
    id: 'objeto',
    title: 'Objeto',
    body: 'Las partes desean intercambiar información confidencial con la siguiente finalidad: {{finalidad}} (la «Finalidad»). Este acuerdo regula cómo debe tratarse esa información.',
  },
  {
    id: 'informacion',
    title: 'Información confidencial',
    body: 'Es toda información, en cualquier formato o soporte, escrita, oral, visual o electrónica, que una parte (la «Parte Reveladora») comunique a la otra (la «Parte Receptora») con ocasión de la Finalidad, incluida información técnica, comercial, financiera, estratégica, de clientes, de producto, código fuente, diseños, precios y propuestas, así como las conclusiones o análisis que se deriven de ella. Tiene carácter confidencial aunque no esté marcada como tal, siempre que por su naturaleza o por las circunstancias de su revelación deba entenderse reservada.',
  },
  {
    id: 'exclusiones',
    title: 'Exclusiones',
    body: 'No será información confidencial la que la Parte Receptora pueda acreditar que: (a) es o llega a ser pública sin incumplimiento de este acuerdo; (b) ya conocía legítimamente antes de recibirla; (c) recibe de un tercero con derecho a revelarla y sin deber de confidencialidad; o (d) desarrolla de forma independiente sin usar la información confidencial.',
  },
  {
    id: 'obligaciones',
    title: 'Obligaciones de la Parte Receptora',
    body: 'La Parte Receptora se compromete a: (a) usar la información solo para la Finalidad; (b) no revelarla a terceros sin autorización previa y por escrito de la Parte Reveladora; (c) limitar el acceso a sus empleados, colaboradores y asesores que necesiten conocerla y estén sujetos a una obligación de confidencialidad equivalente, respondiendo de su incumplimiento; (d) protegerla con medidas de seguridad razonables, al menos las que aplica a su propia información confidencial; (e) no copiarla ni realizar ingeniería inversa sobre ella salvo lo necesario para la Finalidad; y (f) avisar sin demora a la Parte Reveladora si tiene conocimiento de un acceso o uso no autorizado.',
  },
  {
    id: 'ley',
    title: 'Divulgación exigida por ley',
    body: 'Si una autoridad competente exige revelar información confidencial, la Parte Receptora avisará cuanto antes a la Parte Reveladora, siempre que la ley lo permita, para que pueda oponerse o limitar la revelación, y revelará solo lo estrictamente necesario.',
  },
  {
    id: 'duracion',
    title: 'Duración',
    body: 'El acuerdo entra en vigor en la fecha indicada y se aplica también a la información revelada antes de esa fecha en relación con la Finalidad. Las obligaciones de confidencialidad se mantendrán durante {{plazo}} desde esa fecha, incluso si la relación entre las partes termina antes. La información que constituya secreto empresarial seguirá protegida mientras mantenga ese carácter, aunque haya vencido ese plazo.',
  },
  {
    id: 'devolucion',
    title: 'Devolución o destrucción',
    body: 'A petición de la Parte Reveladora, y en todo caso al terminar la relación, la Parte Receptora devolverá o destruirá la información confidencial y sus copias, y lo confirmará por escrito. Podrá conservar las copias que deba guardar por obligación legal o las que residan en copias de seguridad automáticas, que seguirán sujetas a este acuerdo mientras existan.',
  },
  {
    id: 'propiedad',
    title: 'Propiedad intelectual e industrial',
    body: 'La información sigue siendo propiedad de la Parte Reveladora. Este acuerdo no concede licencia ni derecho alguno sobre ella, sobre marcas, patentes, derechos de autor, secretos empresariales u otros derechos de propiedad intelectual o industrial.',
  },
  {
    id: 'sin-compromiso',
    title: 'Sin compromiso de contratar ni garantías',
    body: 'Este acuerdo no obliga a las partes a contratar entre sí ni a seguir intercambiando información. La información se entrega «tal cual», sin garantía de exactitud o integridad, salvo pacto expreso por escrito.',
  },
  {
    id: 'incumplimiento',
    title: 'Incumplimiento y remedios',
    body: 'El incumplimiento de este acuerdo puede causar a la Parte Reveladora un daño difícilmente reparable. La parte incumplidora responderá de los daños y perjuicios causados, y la Parte Reveladora podrá solicitar medidas cautelares y de cesación urgentes, sin perjuicio de cualquier otra acción que le corresponda.',
  },
  {
    id: 'secretos',
    title: 'Secretos empresariales',
    body: 'Las partes reconocen que la información confidencial puede constituir secreto empresarial conforme a la Ley 1/2019, de Secretos Empresariales, y se comprometen a no obtenerla, utilizarla ni revelarla de forma ilícita.',
  },
  {
    id: 'datos',
    title: 'Protección de datos',
    body: 'Si la información incluye datos personales, cada parte los tratará conforme al Reglamento (UE) 2016/679 y a la Ley Orgánica 3/2018, solo para la Finalidad y con las medidas de seguridad adecuadas. Los datos de contacto y de los firmantes de este acuerdo se tratarán para gestionarlo y conservar prueba de su firma, con base en el interés legítimo y en la ejecución del acuerdo, durante el plazo de vigencia y los plazos de prescripción aplicables.',
  },
  {
    id: 'cesion',
    title: 'Cesión',
    body: 'Ninguna parte podrá ceder este acuerdo ni los derechos y obligaciones que se derivan de él sin el consentimiento previo y por escrito de la otra.',
  },
  {
    id: 'integro',
    title: 'Acuerdo completo, modificaciones y nulidad parcial',
    body: 'Este documento recoge el acuerdo completo de las partes sobre su objeto y sustituye a cualquier pacto anterior. Solo podrá modificarse por escrito y con la conformidad de ambas partes. Si alguna cláusula fuera declarada nula o inaplicable, el resto seguirá siendo válido y las partes la sustituirán por otra de efecto equivalente.',
  },
  {
    id: 'firma',
    title: 'Firma electrónica',
    body: 'Las partes aceptan que este acuerdo se firme por medios electrónicos, conforme al Reglamento (UE) 910/2014 (eIDAS) y a la Ley 6/2020, y que los registros de firma (identidad declarada, fecha y hora, dirección IP y huella digital del documento) sirvan como prueba de su aceptación. Cada firmante declara tener facultades suficientes para obligar a la parte que representa.',
  },
  {
    id: 'jurisdiccion',
    title: 'Ley aplicable y jurisdicción',
    body: 'Este acuerdo se rige por la ley española. Para cualquier controversia, las partes se someten a los juzgados y tribunales de Barcelona, con renuncia a cualquier otro fuero que pudiera corresponderles.',
  },
]
