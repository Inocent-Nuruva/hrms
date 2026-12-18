import { expect,test,type Page } from "@playwright/test"
import { installDashboardFixture } from "./helpers/dashboard-fixture"

test.use({ navigationTimeout:120_000 })

const route = "/dashboard/payroll/opening-balances"
const batch = { id:71,reference:"OB-JUL-FIXTURE",payroll_year:2026,cutoff_date:"2026-06-30",go_live_on:"2026-07-01",
  currency:"TZS",source:"IMPORT",status:"DRAFT",prepared_by:33,preparer_name:"Fixture Preparer",go_live_period_id:100,rows:1,errors:0 }
const settings = {opening_balance_v2:true,go_live_period_id:100,variance_tolerance:"1000.00",waived:false}
const employee = {id:42,employee_no:"EMP-042",first_name:"Amina",last_name:"Fixture",department_name:"Finance",
  gross:"9000000.00",paye:"1398000.00",net_pay:"4752000.00",validation_status:"OK"}
const reconciliation = {rows:[{field:"paye",loaded:employee.paye,filed_amount:employee.paye,evidence:"TRA receipt",difference:"0.00",result:"OK"}],
  result:"OK",tolerance:"1000.00",timeline:[],breakdown:[{months_covered:6,employees:1,gross:employee.gross,paye:employee.paye}]}

async function fixture(page:Page,grants:string[]) {
  const user = await installDashboardFixture(page,"company",grants)
  await page.route("**/socket.io/**",(route) => route.abort())
  let job = "READY"
  let state = grants.includes("payroll:ob-prepare") ? "DRAFT" : "SUBMITTED"
  await page.route("**/api/**",async (request) => {
    const path = new URL(request.request().url()).pathname
    if (path==="/api/auth/session") return request.fulfill({json:{...user,companyWidePermissions:grants}})
    if (["/api/users/me","/api/auth/me"].includes(path)) return request.fulfill({json:{...user,data:user}})
    if (path==="/api/opening-balances/batches") return request.fulfill({json:{batches:[{...batch,status:state}],periods:[],settings}})
    if (path.endsWith("/batches/71")) return request.fulfill({json:{...batch,status:state}})
    if (path.endsWith("/batches/71/employees")) return request.fulfill({json:{ rows:[employee],departments:[],page:1,pageSize:25,
      counts:{all:1,active:1,loaded:1,ok:1,warn:0,error:0,not_loaded:0,gross:employee.gross,paye:employee.paye,net_pay:employee.net_pay},
    }})
    if (path.endsWith("/batches/71/employees/42")) return request.fulfill({json:{
      batch,employee,input:{ytd:{basic:"9000000.00",months_covered:6,pension_fund:"NSSF",pension_employee:"900000.00",paye:employee.paye,
        gross:employee.gross,taxable_income:"8100000.00",net_pay:employee.net_pay,validation_status:"OK"},loans:[],leave:[],items:[]},
      audit:[],leaveTypes:[],payElements:[],
    }})
    if (path.endsWith("/employees/42/validate")) return request.fulfill({json:{status:"OK",issues:[],ytd:{gross:employee.gross,net_pay:employee.net_pay}}})
    if (path.endsWith("/reconciliation")) return request.fulfill({json:reconciliation})
    if (path.endsWith("/approve")) {
      expect(request.request().postDataJSON()).toMatchObject({confirm:true,comment:"Agrees with filing"})
      state="LOCKED"
      return request.fulfill({status:201,json:{...batch,status:state}})
    }
    if (path.endsWith("/opening-balances/import")) return request.fulfill({status:201,json:{jobId:"fixture-import",status:job}})
    if (path.endsWith("/import/fixture-import/apply")) {
      job="APPLIED"
      return request.fulfill({status:201,json:{id:"fixture-import",status:job,progress:100,saved:1,preview:[]}})
    }
    if (path.endsWith("/import/fixture-import")) return request.fulfill({json:{
      id:"fixture-import",filename:"opening.xlsx",status:job,progress:100,templateVersion:"HRMS-OB-1",
      summary:{read:1,valid:1,warnings:0,errors:0},sheets:[{sheet:"Opening_Balances",rows:1}],
      issues:[],preview:[{employeeNo:employee.employee_no,basic:employee.gross,paye:employee.paye,months:6}],
    }})
    return request.fulfill({json:[]})
  })
}

test("preparer opens the roster, employee editor and Excel import wizard",async ({page}) => {
  await fixture(page,["payroll:ob-prepare"])
  await page.setViewportSize({width:390,height:844})
  await page.goto(route,{waitUntil:"domcontentloaded"})
  await expect(page.getByRole("heading",{name:"Payroll opening balances"})).toBeVisible()
  await expect(page.getByRole("columnheader",{name:"Employee",exact:true})).toBeVisible()
  const employeeLink = page.getByRole("link",{name:"Open",exact:true})
  await employeeLink.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("heading",{name:"Employee opening balance"})).toBeVisible({timeout:90_000})
  await expect(page.getByLabel("Basic salary",{exact:true})).toHaveValue("9000000.00")
  await page.goto(`${route}/import?batch=71`,{waitUntil:"domcontentloaded"})
  await page.getByRole("button",{name:"Continue to upload"}).click()
  await page.getByLabel(/choose an \.xlsx file/).setInputFiles({name:"opening.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:Buffer.from("fixture")})
  await page.getByRole("button",{name:"Upload and validate"}).click()
  await page.getByRole("button",{name:"Review preview"}).click()
  await page.getByRole("button",{name:"Save as draft"}).click()
  await expect(page.getByText(/1 employee opening balance rows saved/)).toBeVisible()
})

test("approver confirms before locking the reconciled batch",async ({page}) => {
  await fixture(page,["payroll:ob-review","payroll:ob-approve"])
  await page.goto(`${route}/71/review`)
  await expect(page.getByRole("heading",{name:"Review & approve opening balances"})).toBeVisible()
  const approve = page.getByRole("button",{name:"Approve & lock"})
  await expect(approve).toBeDisabled()
  await page.getByLabel("Comment",{exact:true}).fill("Agrees with filing")
  await page.getByRole("checkbox",{name:/confirm the lock/}).check()
  await approve.click()
  await expect(page.getByText("Locked",{exact:true})).toBeVisible()
})
